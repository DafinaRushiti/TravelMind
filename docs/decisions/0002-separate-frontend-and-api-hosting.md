# ADR 0002: Host the Client and API Separately

- Status: Accepted
- Date: 2026-09-22

## Context

The Vite client is a static application, while the Express API requires a server runtime, private credentials, and independently scalable backend execution.

## Decision

Deploy the `client` workspace to Vercel. Containerize the `server` workspace and deploy it to Google Cloud Run using Google Artifact Registry.

## Consequences

- The client uses `VITE_API_URL` for the public backend URL.
- The server uses `CLIENT_URL` to configure an explicit CORS allowlist.
- Backend secrets remain in Cloud Run configuration or Google Secret Manager.
- Client and server deployments can be released and rolled back independently.
