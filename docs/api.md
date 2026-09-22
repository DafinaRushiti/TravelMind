# TravelMind API

This document describes endpoints that are currently implemented. Update it in the same task that adds, changes, or removes an API contract.

## Base URL

- Local development: `http://localhost:3000`
- Production: configured through the client's `VITE_API_URL`

All application endpoints use the `/api` prefix.

## Health

### `GET /api/health`

Returns the API health status. Authentication is not required.

Response status: `200 OK`

```json
{
  "status": "ok"
}
```

No other application endpoints are implemented yet.
