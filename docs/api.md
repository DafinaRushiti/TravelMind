# TravelMind API

This document describes endpoints that are currently implemented. Update it in the same task that adds, changes, or removes an API contract.

## Base URL

- Local development: `http://localhost:3000`
- Production: configured through the client's `VITE_API_URL`

All application endpoints use the `/api` prefix.

Every response includes an `X-Request-ID` header. API errors use this envelope, with the same ID in both places:

```json
{ "error": { "code": "NOT_FOUND", "message": "Endpoint not found.", "requestId": "<UUID>" } }
```

Messages are safe for display; server internals and credentials are not returned. Unknown `/api` routes return `404 NOT_FOUND`, malformed JSON returns `400 INVALID_JSON`, and oversized JSON returns `413 PAYLOAD_TOO_LARGE`. The server validates `PORT`, `CLIENT_URL`, `SUPABASE_URL`, and `SUPABASE_PUBLISHABLE_KEY` before listening.

## Health

### `GET /api/health`

Returns the API health status. Authentication is not required.

Response status: `200 OK`

```json
{
  "status": "ok"
}
```

## Profile

Both endpoints require `Authorization: Bearer <Supabase access token>`. Express verifies the token and uses a request-scoped, user-authorized Supabase client; the profile ID comes from the verified token, never the request body. The hosted `profiles` migration was deployed on 2026-09-23; a real-account API smoke test is still pending.

### `GET /api/profile`

Returns `{ "profile": null }` when the signed-in user has no row yet, otherwise `{ "profile": { "id", "full_name", "avatar_url", "created_at", "updated_at" } }`.

### `PUT /api/profile`

Accepts exactly `{ "full_name": "..." }` (trimmed, at most 120 characters). Creates or updates the caller's own row and returns it in the same `{ "profile": ... }` shape. User-supplied IDs and extra fields are rejected.

Both endpoints return `401` for missing/invalid tokens, `503` when auth configuration or verification is unavailable, and `502` for profile storage failures. `PUT` returns `400` for invalid input. All use the common error envelope above.

## Trips

All trip endpoints require a verified Supabase bearer token. React calls these Express endpoints; it does not read or write trip tables through the Supabase browser SDK. Trip mutations use narrowly authorized PostgreSQL functions that derive ownership from the token and check revisions atomically. Direct table writes remain denied.

Trip fields: `id`, `user_id`, `title`, `destination_name`, nullable `destination_country`, `destination_timezone`, `start_date`, `end_date`, `status`, `revision`, `created_at`, and `updated_at`. Dates are destination-local `YYYY-MM-DD` values. Status is `draft`, `upcoming`, `active`, or `completed`.

### `GET /api/trips?page=1`

Returns `{ "trips": [...], "page": 1, "hasMore": false }` for the caller's trips, ordered by latest update then ID. Page size is 50; pages 1–100 are accepted. No other user's trips are returned.

### `GET /api/trips/:id`

Returns `{ "trip": ... }`. An unknown or unowned ID returns `404 TRIP_NOT_FOUND` without disclosing which case applies.

### `POST /api/trips`

Accepts `title`, `destination_name`, nullable `destination_country`, `destination_timezone` (IANA name), `start_date`, and `end_date`. Creates a `draft` trip owned by the token's user, with revision zero. Returns `201 { "trip": ... }`. The body cannot specify an owner or revision.

### `PUT /api/trips/:id`

Accepts the same fields plus `status` and `expected_revision`. Replaces the editable trip fields and increments revision in one transaction. Returns `{ "trip": ... }`. Stale revisions or dates excluding existing days return `409 TRIP_CONFLICT`; unknown/unowned IDs return `404`.

### `DELETE /api/trips/:id`

Accepts `{ "expected_revision": 0 }`. Deletes the owned trip and its dependent days/items on a matching revision. Returns `204`, or `409` for a stale revision.

Malformed fields/IDs return `400`; unexpected database failures return `502 TRIP_UNAVAILABLE`.

## Itinerary days and items

All endpoints require the same verified bearer token as trips. A day has `id`, `trip_id`, `date`, `day_number`, `created_at`; an item has `id`, `trip_day_id`, `title`, `position`, nullable `start_time`, nullable `duration_minutes`, nullable `notes`, `created_at`, and `updated_at`. Times are local to the trip's destination timezone; no route or travel duration is inferred from them.

`GET /api/trips/:tripId/itinerary` returns `{ "trip": ..., "days": [{ ...day, "items": [...] }] }`, ordered by day number and item position. Unknown or unowned trips return `404`.

`POST /api/trips/:tripId/days` accepts `{ "date": "YYYY-MM-DD", "expected_revision": 0 }` and returns `201 { "day": ... }`. `PUT /api/trip-days/:dayId` accepts the same body and returns `{ "day": ... }`. `DELETE /api/trip-days/:dayId` accepts `{ "expected_revision": 0 }` and returns `204`. A day must be within its trip's date range and unique within that trip. Deleting a day cascades to its items.

`POST /api/trip-days/:dayId/items` and `PUT /api/trip-items/:itemId` accept `title` (1–160 characters), nullable `start_time` (`HH:mm`), nullable positive `duration_minutes`, nullable `notes` (up to 4000 characters), and `expected_revision`. They return `201 { "item": ... }` and `200 { "item": ... }` respectively. `DELETE /api/trip-items/:itemId` accepts `{ "expected_revision": 0 }` and returns `204`. New items append to the selected day. An item may also have nullable Geoapify place snapshot fields (`place_provider`, `external_place_id`, `place_latitude`, `place_longitude`, `place_category`, `place_address`, `place_source`, `place_retrieved_at`). Ordinary item edits preserve these fields.

`POST /api/trip-days/:dayId/places` accepts `{ "place_id": "<Geoapify ID>", "expected_revision": 0 }`. Express verifies fresh Geoapify details, then atomically appends a place-backed item and increments the owned trip revision once. Returns `201 { "item": ... }`. The browser cannot supply the place name or coordinates. Unknown/unowned days return `404`, stale revisions return `409`, invalid input returns `400`, and provider errors return `502`/`503`.

`POST /api/trip-items/:itemId/move` accepts `{ "target_day_id": "<UUID>", "target_position": 0, "expected_revision": 0 }` and returns `{ "item": ... }`. The target day must belong to the same trip. Position is zero-based in the target day's list after removing the moved item; it may be at the end. The transaction compacts both affected days, moves/reorders the item, and increments the trip revision once. An invalid position returns `409` without a partial change.

Each mutation checks ownership and the expected trip revision in a database transaction, then increments it once. Invalid input returns `400`; unknown/unowned IDs return `404`; stale revisions and date/uniqueness conflicts return `409`; database failures return `502`, all with the common error envelope.

## Place discovery (initial backend slice)

`GET /api/destinations/search?q=Barcelona` requires a verified bearer token and 3–100 characters of search text. Express asks Mapbox Geocoding v6 for at most five city results. The response is `{ "destinations": [{ "id", "name", "country", "longitude", "latitude", "provider": "Mapbox" }] }`. Results are temporary search data; this endpoint does not persist them. Invalid queries return `400`, missing provider configuration returns `503`, and provider errors or invalid responses return `502`. Explore displays these results with a Mapbox map.

`GET /api/places/search?lon=2.17&lat=41.4&category=sights` requires a verified bearer token. Categories are `sights`, `restaurants`, `cafes`, and `parks`. Longitude and latitude must be finite coordinates. Express searches Geoapify within 2 km of the supplied point, capped at 20 results. The response is `{ "places": [...] }`; each place contains `id`, `name`, `latitude`, `longitude`, `category`, nullable `address`, `provider`, and required OpenStreetMap/Geoapify attribution. Unnamed results are omitted. No search results are saved by this endpoint. Invalid queries return `400`, missing provider configuration returns `503`, and provider errors or invalid provider responses return `502`. Explore connects these endpoints to a map/results layout; a saved place can then be added to a trip day.

Mapbox and Geoapify requests have a shared five-second deadline and at most one retry for HTTP `502`, `503`, or `504` (or a transient network failure). Invalid input, malformed provider responses, and `429` responses are not retried. The Explore client aborts an older search when the user starts a newer one or leaves the screen.

### Saved places

`GET /api/favorites?page=1` returns `{ "favorites": [...], "page": 1, "hasMore": false }` for the caller only. Page size is 50; pages 1–100 are accepted. Favorites include the stored Geoapify place ID, name, coordinates, category, address, retrieval/creation timestamps, and Geoapify/OpenStreetMap provenance.

`POST /api/favorites` accepts only `{ "place_id": "<Geoapify ID>" }`. Express requests and validates the named Geoapify `details` feature, keeps the original Places search ID (the details feature can have a different ID), stores only the approved fields in an owner-scoped transaction, and returns `201 { "favorite": ... }`. Repeating the save updates the caller's existing favorite rather than creating a duplicate. Missing/invalid places return `404`; provider failures return `502` or `503` when unconfigured.

`DELETE /api/favorites/:id` deletes only the caller's favorite and returns `204`; unknown or unowned IDs return `404`. The browser SDK does not directly write the favorites table. The authenticated database RPC still enforces ownership if called outside Express, but provider-field verification is enforced by the Express path, not the RPC. All endpoints require a verified bearer token and use the common error envelope.
