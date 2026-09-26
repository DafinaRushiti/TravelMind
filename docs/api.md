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

### `POST /api/trips/verified`

The manual My Trips creation path accepts exactly `title`, `destination_id`, `destination_name`, nullable `destination_country`, `start_date`, and `end_date` (inclusive, at most 366 days). Express rechecks the selected Mapbox city and resolves its timezone through Geoapify; it ignores any client-supplied timezone. The owner-scoped `create_trip_with_days` RPC inserts the draft trip and every day in a single database transaction. Returns `201 { "trip": ... }`; the trip has revision zero and its days are immediately available from the itinerary endpoint. Bad dates or a city that fails re-verification return `400`, missing provider setup `503`, provider failure `502`, and database failure uses the ordinary trip error contract. This endpoint is a confirmed manual action, not an AI proposal or an idempotent retry contract.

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

`POST /api/trip-days/:dayId/places` accepts `{ "place_id": "<Geoapify ID>", "expected_revision": 0 }`. Express first loads the caller's owned trip day, verifies fresh Geoapify details and the trip's Mapbox city center, rejects places farther than 25 km from that destination, then atomically appends a place-backed item and increments the trip revision once. Returns `201 { "item": ... }`. The browser cannot supply the place name or coordinates. Unknown/unowned days return `404`, stale revisions return `409`, out-of-city places or unresolved destinations return `422`, invalid input returns `400`, and provider errors return `502`/`503`.

Explore, Saved Places, and the trip workspace call this endpoint. The place does not need to be saved as a favorite first. The Explore and Saved Places chooser loads all owned trip pages. Trips created through the verified manual flow already contain their date-range days; older trips created through the original endpoint may not.

`POST /api/trip-items/:itemId/move` accepts `{ "target_day_id": "<UUID>", "target_position": 0, "expected_revision": 0 }` and returns `{ "item": ... }`. The target day must belong to the same trip. Position is zero-based in the target day's list after removing the moved item; it may be at the end. The transaction compacts both affected days, moves/reorders the item, and increments the trip revision once. An invalid position returns `409` without a partial change.

`PUT /api/trip-items/:itemId/fixed` accepts `{ "is_fixed": boolean, "expected_revision": number }` and returns the updated item. It checks trip ownership and revision. `is_fixed` marks a user-reported plan; it does not verify a booking.

Each mutation checks ownership and the expected trip revision in a database transaction, then increments it once. Invalid input returns `400`; unknown/unowned IDs return `404`; stale revisions and date/uniqueness conflicts return `409`; database failures return `502`, all with the common error envelope.

### Walking route for a trip day

`GET /api/trips/:tripId/days/:dayId/route` requires a verified bearer token. Express first reads the owned itinerary, then sends the selected day's ordered place-backed stops to Mapbox Directions with the `walking` profile. Fewer than two place stops returns `{ "route": null }`. A route returns `{ "route": { "distanceMeters", "durationSeconds", "geometry": { "type": "LineString", "coordinates": [[longitude, latitude], ...] }, "legs": [{ "distanceMeters", "durationSeconds" }], "stopIds": [...], "provider": "Mapbox" } }`. More than 25 place stops returns `422`; unknown or unowned trips/days return `404`; invalid IDs return `400`; provider failure returns `502` or `503` when unconfigured. The route is calculated on demand and is not stored. The trip page shows its line, walking distance, and travel time for the selected day.

## Place discovery (initial backend slice)

`GET /api/destinations/search?q=Barcelona` requires a verified bearer token and 3–100 characters of search text. Express asks Mapbox Geocoding v6 for at most five city results. The response is `{ "destinations": [{ "id", "name", "country", "longitude", "latitude", "provider": "Mapbox" }] }`. Results are temporary search data; this endpoint does not persist them. Invalid queries return `400`, missing provider configuration returns `503`, and provider errors or invalid responses return `502`. Explore displays these results with a Mapbox map.

`POST /api/destinations/trip-preview` requires the same bearer token and `{ "destination_id", "destination_name", "destination_country": string|null, "start_date": "YYYY-MM-DD", "end_date": "YYYY-MM-DD" }`. The chosen city must match a fresh Mapbox search; Geoapify reverse geocoding supplies a validated IANA timezone at that coordinate. Returns `{ "destination": { "id", "name", "country", "longitude", "latitude", "provider": "Mapbox", "timezone" }, "days": [{ "day_number", "date" }], "saved": false }`. Days include both arrival and departure and are capped at 366. The endpoint never creates a trip or day. Invalid dates/selection return `400`, missing configuration `503`, and provider disagreement, malformed data, or availability errors `502`.

`GET /api/places/search?lon=2.17&lat=41.4&category=sights` requires a verified bearer token. Categories are `sights`, `restaurants`, `cafes`, `parks`, and `shopping` (Geoapify shopping malls). Longitude and latitude must be finite coordinates. Express searches Geoapify within 2 km of the supplied point, capped at 20 results. The response is `{ "places": [...] }`; each place contains `id`, `name`, `latitude`, `longitude`, `category`, nullable `address`, `provider`, and required OpenStreetMap/Geoapify attribution. Unnamed results are omitted. No search results are saved by this endpoint. Invalid queries return `400`, missing provider configuration returns `503`, and provider errors or invalid provider responses return `502`. Explore connects these endpoints to a map/results layout; a saved place can then be added to a trip day.

`GET /api/places/trip/:tripId?category=sights` requires an owned trip and one of the same five categories. Express resolves the trip's verified Mapbox destination center, searches Geoapify within 2 km, and returns nearby attributed place cards in `{ "places": [...] }` without saving anything. Unknown or unowned trips return `404`; invalid IDs/categories return `400`; an unresolved destination returns `422`; provider failures return `502`/`503`. The trip workspace uses the results for direct Add to day, independently of AI and Saved Places.

`POST /api/places/discover` requires a bearer token and JSON `{ "destination_id", "destination_name", "destination_country", "start_date", "end_date", "category" }`. The destination fields must match a newly verified Mapbox city; the backend also checks its timezone and dates, then searches Geoapify within 2 km of the city center. It returns `{ "destination": ..., "places": [...] }`, with at most 20 named places and provider attribution. This read-only endpoint does not save favorites or itinerary stops. A mismatched city or invalid dates return `400`; missing provider configuration returns `503`; provider failures return `502`. It powers the unsaved AI Guide place choices; the separate day-preview endpoint generates a schedule.

`POST /api/ai/new-trip/select-places` requires a bearer token and a verified destination selection, trip dates, interests, and pace. It verifies the Mapbox destination for at most 14 days, searches bounded Geoapify categories through the allowlisted discovery tool, and asks OpenRouter to choose only returned place IDs. Optional `excluded_place_ids` (at most 20) removes stops already used on other drafted days when replanning one day; it cannot exclude a fixed stop. The backend rejects invented, duplicate, over-limit, and out-of-range choices. It returns unsaved verified places and days with place IDs. AI usage limits apply; the selected IDs still pass the separate day-preview and exact final review endpoints. Missing candidates return 422, invalid input 400, quota 429, and provider or invalid-model output 502.

Selection and new-trip day scheduling use short model-facing references mapped back to verified provider IDs before validation. Each permits one repair attempt after invalid structured output, inside the existing request reservation; invalid results are never applied. Food terms such as pasta and pizza include restaurant discovery. If both day-scheduling attempts are invalid, the day-preview endpoint can produce a provisional timetable for the same verified places when the time window fits and there are no fixed stops. Its response sets `preview.provisional_schedule: true`; route and final schedule checks still apply. If no safe timetable fits, it returns the existing invalid-output error.

`POST /api/ai/new-trip/replace-place` requires a bearer token, the verified destination/date selection, `day_date`, one to four current `place_ids`, any `fixed_place_ids`, and a natural-language `request`. Optional `excluded_place_ids` (at most 20) prevents choosing a place already drafted on another day. The backend re-verifies the current places and day, uses bounded AI output to identify one flexible stop and a category, calls the allowlisted discovery tool, and accepts only a verified nearby candidate returned by that tool. It returns `{ "target_place_id", "replacement", "day_date" }` without changing saved data. The client then requests a new day preview with the replacement ID; failure leaves the existing unsaved draft intact. AI usage limits apply. Fixed-stop replacement and unavailable candidates return `422`; invalid input returns `400`; provider or invalid-model failures return `502`.

`POST /api/places/named` requires a bearer token, a verified destination and date range, and a reported place `name`. It queries up to ten nearby Geoapify POIs, returns at most three name-matching places within 25 km, and does not save them. The client automatically selects a unique match and asks the user to choose when multiple matches remain. `POST /api/ai/new-trip/select-places` also accepts optional `fixed_stops` entries with `day_date`, `place_id`, `start_time`, and `duration_minutes`; each place ID is re-verified near the destination and must appear in the model's selected stops on its stated date. The subsequent day-preview request includes those same fixed stops so exact times and durations survive scheduling and final review.

`POST /api/ai/new-trip/day-preview` requires a bearer token and JSON `{ "destination_id", "destination_name", "destination_country", "start_date", "end_date", "day_date", "place_ids", "preferences" }`. It accepts one to four distinct Geoapify place IDs, re-verifies the Mapbox city/timezone and each place, rejects places farther than 25 km from the destination center, and checks that `day_date` belongs to the trip. The server charges the existing per-user AI usage limit, asks OpenRouter for a chronological schedule using only those exact IDs, validates times and durations, and requests a Mapbox walking route for two or more stops. The response is `{ "preview": { "destination", "day_date", "items", "route", "route_unavailable", "schedule_review", "saved": false } }`. Items include verified coordinates and `duration_is_suggestion: true`; route values are real Mapbox data or null if unavailable. Known travel-time conflicts return `422`; unavailable routing is shown as unverified unless a walking limit requires rejection. This endpoint does not create a trip, save stops, or verify opening hours. Bad input/IDs/locations return `400`, quota errors `429`, unconfigured AI `503`, and provider/invalid-model failures `502`.

An optional strict `constraints` object on day preview has `pace` (`relaxed`, `balanced`, or `active`), `startTime`, `endTime`, `foodStop`, nullable `maxWalkingKm`, and nullable `maxLegMeters`. Pace permits at most two, three, or four stops respectively and requires a longer gap for slower plans. A requested food stop must be a verified food-category place among the selected stops. Walking and per-leg limits use the returned Mapbox route; an unavailable or over-limit route returns `422` instead of an unchecked plan. These checks do not verify opening hours or all schedule travel-time gaps.

`POST /api/ai/new-trip/revise-day-preview` accepts the same verified destination, day, preferences, and optional constraints, plus `request` (3–1000 characters) and current `items` (`place_id`, `start_time`, `duration_minutes`) matching `place_ids`. It re-verifies the destination and each place, validates the supplied preview, asks the model to revise order/times/durations or remove a stop, validates the result against the allowed IDs and constraints, and checks the resulting Mapbox route when walking limits are set. It returns `{ "preview": ..., "changes": ["..."] }` without saving. Invalid input or locations return `400`, quota errors `429`, unmet route limits `422`, and provider/model failures `502` or `503`. The final trip still requires the separate proposal and confirmation flow.

`POST /api/ai/new-trip/proposals` requires a bearer token and JSON `{ "title", "destination_id", "destination_name", "destination_country", "start_date", "end_date", "day_date", "items": [{ "place_id", "start_time", "duration_minutes" }] }`. It accepts one to four nonoverlapping planned stops for one trip day. The server re-verifies the Mapbox city/timezone and Geoapify place metadata, rejects places outside the city area, validates the exact schedule, and stores an owner-scoped proposal expiring after ten minutes. It returns `201 { "proposal": ... }`; no trip is created yet. `GET /api/ai/new-trip/proposals/:id` reads only the caller's proposal and supports ambiguous-result recovery. `POST /api/ai/new-trip/proposals/:id/apply` atomically creates the trip, all inclusive days, and accepted stops, then returns `{ "proposal": { "id", "status": "applied", "trip_id", "applied_at" } }`. Repeating apply returns the same recorded trip ID. A missing/foreign proposal returns `404`; an expired proposal returns `410`; invalid input returns `400`; storage errors return `502`. The UI requires a separate final confirmation after showing the server-recorded snapshot. Remaining trip days start empty, so this is not yet a complete multi-day AI plan.

`POST /api/ai/new-trip/multi-day-proposals` accepts the same trip and destination fields with `"days": [{ "date": "YYYY-MM-DD", "items": [{ "place_id", "start_time", "duration_minutes" }], "max_walking_km": null, "max_leg_meters": null }]` in place of `day_date` and `items`. It accepts up to twenty distinct places across up to twenty planned days, at most four stops per day. Dates must belong to the verified inclusive range, and place IDs may not repeat across days. Optional per-day walking limits are rechecked against Mapbox at final review. Optional `fixed_commitments` entries contain `day_date`, `place_id`, `start_time`, and `duration_minutes` and must exactly match accepted stops. Express re-verifies every place, destination, and nonoverlapping day schedule, and rejects a known travel-time conflict or unmet walking limit before storing the owner-scoped snapshot. Missing route data is explained when no walking limit was selected. The response includes `schedule_reviews`; the stored snapshot includes `multi_day_operations` with `dayDate` on each stop and `fixed_commitments`. Apply creates all trip days and accepted stops atomically, marking matching fixed stops, and retries return the same trip ID. Other days may remain empty; opening hours and bookings are not verified.

`POST /api/ai/new-trip/day-preview` and `/revise-day-preview` accept optional `fixed_stops` with exact `place_id`, `start_time`, and `duration_minutes` from the selected verified places. The model output must preserve them. Their responses include `schedule_review` plus `max_walking_km` and `max_leg_meters` for final review. `POST /api/ai/day-revision/proposals` accepts `allow_fixed_changes` (default false); changing a stored fixed stop without it returns `422 FIXED_COMMITMENT_CHANGE`. Known Mapbox travel-time conflicts return `422 SCHEDULE_TRAVEL_CONFLICT`. Suggested durations, opening hours, and bookings are clearly distinguished from verified route data.

`GET /api/ai/new-trip/proposals/:id` rechecks the stored proposal's stop coordinates with Mapbox and returns `schedule_reviews` for recovery after refresh. If routing is unavailable, the review says that travel-time feasibility is unverified. The stored proposal remains the exact confirmation target; a route check does not modify its stops.

## Controlled AI tools

The internal allowlist in `server/src/services/ai-tool-service.ts` defines two read-only tools and one proposal-only change tool. They are backend orchestration contracts, not public endpoints that bypass Express authentication:

- `discover_destination_places` accepts an exact Mapbox destination selection, trip dates, and one of `sights`, `restaurants`, `cafes`, `parks`, or `shopping`. It re-verifies the destination and delegates to the bounded Geoapify place search. `POST /api/places/discover` uses this tool after bearer authentication.
- `calculate_walking_route` accepts the exact destination fields and two to four distinct Geoapify place IDs. It re-verifies the destination and every place, rejects candidates farther than 25 km from the destination center, and delegates route distance, duration, geometry, and legs to Mapbox. The new-trip day-preview workflow uses this tool for its route.
- `propose_saved_place_addition` accepts an owned trip/day/saved-place ID, expected trip revision, start time, and duration. It loads the caller's itinerary and saved place, rejects a stale revision, foreign day, or place outside the trip destination area, then stores an expiring proposal with the shared proposal service. It returns the exact preview and proposal ID but does **not** apply the change. Only the separate authenticated `POST /api/ai/itinerary/proposals/:id/apply` confirmation can write the stop.

All definitions use closed JSON schemas (`additionalProperties: false`), and the executor validates them again with Zod. The executor requires the authenticated Express context. The change tool may persist a pending proposal, never a trip or stop; database ownership/revision checks also apply at proposal creation and confirmation. For a verified unsaved destination, chat offers OpenRouter **only** `discover_destination_places`; it accepts at most one tool call, rejects changed destination fields, executes it on the backend, and then asks for a final response with further tool calls disabled. With an owned trip/day selected, chat instead offers only `propose_saved_place_addition` for a bounded list of nearby owned saved places. The backend validates the selected candidate and creates a pending proposal; the model cannot apply it. Forged trip/day/favorite/revision fields, extra arguments, malformed or multiple tool calls, and an attempted apply tool call are rejected before execution. Route tools are not offered to chat. A live signed-in model check remains open. This follows [OpenRouter's user-defined tool-calling contract](https://openrouter.ai/docs/guides/features/tool-calling).

`GET /api/places/:id/image` requires the same bearer token and a Geoapify place ID. It returns `{ "image": null }` or `{ "image": { "url", "alt", "credit", "sourceUrl", "creditUrl", "label" } }`. Express searches Pexels using the verified place name and destination and selects a stable landscape result. The label describes it as destination travel inspiration because stock search does not prove that an obscure POI is depicted. Positive results are cached for 24 hours and missing results for one hour, up to 200 entries per server instance. `PEXELS_API_KEY` remains server-only. Invalid IDs return `400`; provider failures return `502` or `503`. Ratings are not returned.

`GET /api/trips/:id/image` requires authentication and an owned trip UUID. It returns the same image shape using the trip's stored destination name and country; callers cannot override the search query. Invalid IDs return `400`, missing or unowned trips `404`, and unavailable photos/providers `502`. Destination results share the existing bounded in-memory cache across trips to the same city/country (24 hours positive, one hour missing). My Trips loads these images as cards approach the viewport and displays attribution and the travel-inspiration label. This caches provider metadata, not image files.

Google does not supply a photo for every place. The client displays a neutral fallback when the match fails or a photo cannot load. Google Text Search and Places UI Kit calls have separate billing SKUs; configure quotas and monitor usage in Google Cloud.

Mapbox and Geoapify requests have a shared five-second deadline and at most one retry for HTTP `502`, `503`, or `504` (or a transient network failure). Invalid input, malformed provider responses, and `429` responses are not retried. The Explore client aborts an older search when the user starts a newer one or leaves the screen.

### Saved places

`GET /api/favorites?page=1` returns `{ "favorites": [...], "page": 1, "hasMore": false }` for the caller only. Page size is 50; pages 1–100 are accepted. Favorites include the stored Geoapify place ID, name, coordinates, category, address, retrieval/creation timestamps, and Geoapify/OpenStreetMap provenance.

Add `trip_id=<owned trip UUID>` to list only saved places in an approximately 25 km area around that trip's verified Mapbox city center. The city and country must match the trip; an ambiguous or unresolved destination returns `422` rather than mixing places from another city. An unknown or unowned trip returns `404`. Without `trip_id`, the endpoint remains the full personal collection. This is a geographic filter over stored coordinates, not a new city column or a claim about precise municipal boundaries. It requires Mapbox destination lookup to be configured and available (`503`/`502` otherwise).

`POST /api/favorites` accepts only `{ "place_id": "<Geoapify ID>" }`. Express requests and validates the named Geoapify `details` feature, keeps the original Places search ID (the details feature can have a different ID), stores only the approved fields in an owner-scoped transaction, and returns `201 { "favorite": ... }`. Repeating the save updates the caller's existing favorite rather than creating a duplicate. Missing/invalid places return `404`; provider failures return `502` or `503` when unconfigured.

`DELETE /api/favorites/:id` deletes only the caller's favorite and returns `204`; unknown or unowned IDs return `404`. The browser SDK does not directly write the favorites table. The authenticated database RPC still enforces ownership if called outside Express, but provider-field verification is enforced by the Express path, not the RPC. All endpoints require a verified bearer token and use the common error envelope.

## AI Guide text chat

The local development server can bypass the daily AI usage count for one verified account configured through `AI_DEV_UNLIMITED_EMAIL` in ignored `server/.env`, provided `NODE_ENV=development` and `CLIENT_URL` uses localhost or 127.0.0.1. It still permits only one active AI request for that account in the server process. Other accounts and nonlocal servers continue to use Supabase's daily reservation RPC and return `AI_DAILY_LIMIT` when exhausted. This is a server configuration change; the API request and response shapes are unchanged.

`POST /api/ai/planning-context` accepts `{ "message": "...", "context"?: priorContext }` (message: 1–2000 characters) with a verified bearer token. It returns `{ "context": { "destination": string|null, "start_date": "YYYY-MM-DD"|null, "end_date": "YYYY-MM-DD"|null, "selected_day": "YYYY-MM-DD"|null, "interests": string[], "pace": "relaxed"|"balanced"|"packed"|null, "commitments": [{ "date": "YYYY-MM-DD"|null, "time": "HH:mm"|null, "place_name": string }] }, "questions": string[] }`. The optional prior context is validated and lets a follow-up answer refine an existing user-corrected brief. Dates must be real calendar dates; a selected day must be inside the trip range. Questions identify missing destination, dates, selected day, or fixed-plan date/time. On an initial message without an explicit four-digit year, extracted dates are cleared and clarification is required. The selected day is a planning preference, and fixed plans are user reports; neither is a verified booking or a saved stop. This is an **unsaved brief** until the destination is independently verified. It shares the authenticated AI usage limit with chat. Invalid input returns `400`, quota errors `429`, missing configuration `503`, and malformed/provider failure `502`.

The brief also accepts optional `duration_days` (1-20 or null) and `proposed_end_date` (calendar date or null). An arrival date with a stated duration produces a proposed inclusive departure date and a confirmation question; an explicit affirmative follow-up accepts it. Impossible ISO or English month-name dates in the input produce a clarification before model extraction, with trip dates cleared. A duration/range mismatch asks for correction instead of silently changing the dates. These fields describe an unsaved brief and require no database migration.

`POST /api/ai/chat` requires a verified bearer token. Accepts `{ "message": "...", "trip_id": "<optional UUID>", "day_id": "<optional UUID, requires trip_id>", "history": [{ "role": "user|assistant", "content": "..." }] }`. `message` is 1–2000 characters. `history` defaults to empty, holds at most six entries of 1–1000 characters each and 4000 characters total. Ordinary responses are `{ "reply": "..." }`. Conversation history is supplied by the browser and is not saved in the database; it is treated as untrusted input. The AI Guide page retains its conversation only in the current tab.

For an unsaved trip preview, the client may instead send `destination_selection: { "destination_id", "destination_name", "destination_country", "start_date", "end_date" }`; it cannot be combined with `trip_id`. Express re-verifies the Mapbox city and Geoapify timezone before reserving AI usage. Chat may then make one read-only, backend-executed place-discovery call with exactly that destination and a supported category. The response includes `{ "reply", "destination_id", "places" }`; `places` is empty when no tool was used. Returned cards retain Geoapify/OpenStreetMap provenance and support Include, Show another, and View on map without saving favorites. A valid call can require two OpenRouter completions within one 20-second request deadline; a malformed or adversarial call fails safely. Model text alone is never turned into a place ID.

When `trip_id` is supplied, Express fetches that trip under the authenticated user's identity and gives OpenRouter only its destination, date range, and timezone as context. Unknown or unowned trip IDs return `404`. With `day_id`, Express also verifies the owned day and provides bounded nearby saved-place candidates. An explicit request to add one candidate can return `{ "reply", "proposal" }`; the proposal is pending and must be separately confirmed in the Plan pane. Without a valid candidate or tool call, chat stays read-only. The browser cannot supply authoritative trip context. OpenRouter requests are server-only, use a configured `OPENROUTER_MODEL`, and cap each completion at 500 tokens. The route does not retry a potentially billed request.

## AI itinerary proposals (Phase 8 in progress)

`POST /api/ai/itinerary/proposals` accepts `{ "trip_id": "<UUID>", "day_id": "<UUID>", "preferences": "<optional, up to 500 characters>" }` with a bearer token. Express obtains the owned trip day and saved places, asks OpenRouter for 1–4 distinct saved-place IDs, validates their times and non-overlap, and stores a 10-minute proposal. The `201` response includes the exact proposed names, addresses, coordinates when available, suggested times, durations, and proposal ID. Coordinates let the client show proposal markers; the walking route is recalculated after application. Generation does **not** change the itinerary. It uses the same per-user AI usage reservation as chat.

Saved-place proposal candidates are now filtered to the trip's verified destination area before they reach the model. A Paris favorite cannot become a Barcelona proposal candidate. If no nearby saved place is available, the endpoint returns `422 NO_SAVED_PLACES`; an unresolved destination returns `422 DESTINATION_UNRESOLVED`. This interim generator still requires favorites; Phase 9 discovery will remove that prerequisite.

`GET /api/ai/itinerary/proposals/:id` reads an owned stored proposal and returns its exact operations plus `items` with the owned day date, saved-place name/address, time, and duration for review after refresh. If a saved place is no longer available, its item is labeled unavailable and the recovered UI blocks confirmation. `POST /api/ai/itinerary/proposals/:id/apply` is the explicit confirmation action: it atomically appends the proposed saved places and advances the trip revision once. Repeating an applied request returns the recorded result without adding duplicates. A changed trip returns `409 AI_PROPOSAL_STALE`; expiry returns `410 AI_PROPOSAL_EXPIRED`; an unowned or unknown proposal returns `404 AI_PROPOSAL_NOT_FOUND`. Invalid model output and provider failures return `502`. Local database and UI confirmation tests pass; a hosted signed-in and live model smoke test remains.

### Saved-day AI revisions

`POST /api/ai/day-revision/proposals` accepts a bearer token and `{ "trip_id", "day_id", "request", "preferences"?, "constraints"? }`. The request describes an order, time, duration, or removal change in natural language. The selected owned day may have one to five mapped stops; newly added flexible stops can be unscheduled; other stops remain manually editable. `constraints` has the same strict pace, day window, food-stop, total walking, and per-leg proximity fields as the new-trip preview. Express validates the model's result against only the selected day's item IDs, obtains a Mapbox walking route for two or more resulting stops, and rejects unverifiable or exceeded walking limits with `422`. It returns `201` with a ten-minute, unsaved proposal containing exact remaining stops, removed stop names, an explanation, and the route when available. A no-op returns `422`. Opening hours, bookings, and full travel-time schedule feasibility are not verified.

`GET /api/ai/day-revision/proposals/:id` returns the caller's stored proposal for refresh recovery. `POST /api/ai/day-revision/proposals/:id/apply` is the separate confirmation: it atomically replaces the selected day's order, suggested times and durations, and removes omitted stops, then advances the trip revision once. Repeated confirmation returns the recorded result. A foreign or unknown proposal returns `404`, a changed trip `409`, and an expired proposal `410`; invalid inputs return `400`. Proposal creation uses the normal AI usage limit. Direct table writes are denied by RLS and grants; the model never applies the proposal.

The Guide disables confirmation when its visible proposal has expired and can query the proposal after an uncertain apply response. The browser keeps only the pending proposal ID in user-scoped session storage for this tab. After refresh, Guide calls the authenticated owner-scoped GET endpoint to load the exact stored operations and status before offering confirmation; expired proposals remain blocked and applied proposals link to the saved trip. Conversation, selected places, and unprepared previews are not restored. The database proposal remains owner-scoped until expiry, and the saved trip/itinerary can still be checked through the normal trip endpoints.

Before the provider call, an atomic database reservation limits each user to 20 attempted calls per UTC day and one active call at a time across API instances. Failed calls still count; an abandoned active reservation stops blocking concurrent requests after 45 seconds. Invalid input returns `400`; daily and concurrent limits return `429`; missing AI configuration returns `503`; usage-check failure returns `503`; provider failure returns `502`. All use the common error envelope and no private key is returned. The AI UI shows loading, recovery, and configuration errors.
# Active journey and place guide

The saved-day revision endpoint now accepts one to five mapped stops. Newly added flexible stops may have no time; the proposal assigns reviewed times before confirmation. Fixed stops still require scheduled times. The optional `full` pace permits five planned stops.

For confirmed-stop guide replies, `place` may also include `description` and `website` from a Geoapify details feature matched by name and coordinates. These are provider place details, not evidence for historical claims. A missing or failed details lookup does not block the guide.

All endpoints require a verified bearer token and an owned trip/day. `GET /api/trips/:tripId/days/:dayId/journey` returns `{ journey: null | { day_id, trip_id, user_id, current_item_id, progress, revision, itinerary_revision, started_at, updated_at }, itineraryChanged }`. Progress values are `arrived`, `visited`, or `skipped`. It does not infer location.

`POST /api/trips/:tripId/days/:dayId/journey` accepts `{ action, item_id, expected_revision, expected_trip_revision }`, where action is `start`, `resume`, `arrive`, `visited`, `skip`, or `next`. `item_id` is a UUID or null. The backend RPC checks ownership, selected day, both revisions, and the action transition atomically. It returns `{ journey }`. Start requires at least one stop. Resume reconciles changed itineraries and clears any earlier arrival so the user must confirm it again. Explicit arrival may select another unfinished stop; this does not silently mark the earlier one visited. Invalid input is `400`, unknown/unowned trip or day `404`, empty day `422`, and stale/invalid transitions `409`.

`POST /api/trips/:tripId/days/:dayId/journey/guide` accepts `{ message, item_id? }`. An arrival phrase such as “I'm at the Duomo” returns `{ kind: "arrival_choices", choices: [{ id, name }], message }` from unfinished stops on the selected day. The user must confirm arrival through the journey action before explanations. At a confirmed current stop, the endpoint retrieves nearby, matching Wikipedia source material and returns `{ kind: "explanation", item_id, name, place, explanation, notice, grounded, sources }`. `place` contains the itinerary stop's saved address, category, provider, and the trip destination/country; it is displayed even if no article matches. It is place metadata, not historical evidence. Sources include title, URL, and license. If no reliable source matches, `grounded` is false and the response says so without fabricated history. Source-backed model responses are validated before display. AI usage reservation applies only when a source is available; provider or model failure returns `502` and leaves journey progress intact. The browser's Listen control uses local speech synthesis and sends no audio to this endpoint.
