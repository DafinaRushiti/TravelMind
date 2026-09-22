# TravelMind Deployment

## Intended topology

```text
Browser
   |
   v
Vercel: React/Vite client
   |
   | HTTPS REST API
   v
Google Cloud Run: Dockerized Express server
   |
   +--> Supabase
   +--> OpenRouter
   `--> Mapbox
```

## npm-workspaces dependency model

Run `npm install` or `npm ci` at the repository root. The root `package-lock.json` controls both workspaces. Each workspace continues to declare its own dependencies in its own `package.json`.

npm may hoist compatible dependencies into root `node_modules`. Workspace-level `node_modules` directories may appear for conflicts or tool caches. In particular, `client/node_modules/.tmp` is TypeScript build cache, not a separate client installation.

Never manually rearrange or commit dependency directories.

## Vercel client

- Root directory: `client`
- Framework: Vite
- Build command: `npm run build`
- Output directory: `dist`
- `VITE_API_URL`: the Cloud Run HTTPS API URL

Only public values may use the `VITE_*` prefix because Vite embeds them in the browser bundle.

## Cloud Run server

When deployment becomes an active task, create a server-focused multi-stage Docker build that:

- installs from the root lockfile with `npm ci`
- compiles the server TypeScript
- runs only production output and dependencies in the final image
- reads Cloud Run's `PORT` environment variable
- accepts traffic on `0.0.0.0`
- excludes host dependencies, tests, local caches, `.env`, and Git metadata

Push the image to Google Artifact Registry and deploy it to Cloud Run. Supply secrets through Cloud Run configuration or Google Secret Manager, never image layers.

Set `CLIENT_URL` to the production Vercel origin and configure Express CORS with an explicit allowlist. CORS is not authentication; protected endpoints must still validate Supabase sessions and authorization.

## Deployment order

1. Run `npm test` and `npm run build`.
2. Build and deploy the backend image to Cloud Run.
3. Configure Vercel's `VITE_API_URL` with the Cloud Run URL.
4. Configure Cloud Run's `CLIENT_URL` with the Vercel domain.
5. Deploy the client to Vercel.
6. Verify health, CORS, authentication, and an end-to-end API request.

Do not create Docker configuration before Docker deployment is requested.

## Planned operational baseline

Implement before the first deployed demo; none of this is currently configured.

- Validate backend environment configuration with Zod at startup. Add client public Auth/map configuration when those integrations are implemented; never expose private tokens.
- Replace the current unrestricted `cors()` with the documented origin allowlist and allow the bearer Authorization header. Use explicit development/production origins. Configure Vercel SPA fallback routing for direct React Router URLs.
- Keep development and deployed data/credentials separate. Choose compatible service regions, set Cloud Run scaling/concurrency limits, and document the runtime version and provider budgets.
- Run root tests/builds in CI. Once Supabase exists, also run migration replay and real RLS tests against an isolated local database.
- Follow [the migration workflow](migrations.md): apply compatible migrations once before the API rollout. Preserve compatibility with the previously deployed API/client and document application rollback separately from database recovery.
- Configure an available backup/export strategy and verify restoration on a disposable database before relying on it. Record the plan's actual capabilities rather than assuming point-in-time recovery.
- Use structured server logs with request ID, operation, status, duration, and safe provider usage metadata. Exclude bearer tokens, secrets, raw provider payloads, and private chat/location content. Set a deliberate log/conversation retention policy during implementation.
- Set application deadlines below the hosting request timeout. Cloud Run can return a timeout while container code continues running, so timeout/cancellation and transaction outcome handling belong in the application. Avoid essential background work after sending a response. See [Cloud Run timeout behavior](https://docs.cloud.google.com/run/docs/configuring/request-timeout), checked 2026-09-22.
- Verify production health, direct frontend navigation, CORS, authentication, a database-backed operation, and a controlled provider failure after deployment. The current health endpoint proves process responsiveness only.
