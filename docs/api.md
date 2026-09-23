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
