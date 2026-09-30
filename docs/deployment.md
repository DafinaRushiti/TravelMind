# TravelMind Deployment

## Intended topology

Deployment target selected on 2026-09-29: Vercel frontend and Render Free Docker backend, retaining hosted Supabase. Cloud Run instructions below remain an alternative.

### Current hosted development deployment

- Frontend: `https://travel-mind-blond.vercel.app`, Vercel project `travel-mind` in `dafina-s-projects`. Root `client`, Vite, Node 22, build `npm run build`, output `dist`, install `cd .. && npm ci` using the root lockfile.
- Backend: `https://travelmind-api-3qsi.onrender.com`, Render service `travelmind-api` (`srv-dattt1ek1f9s739kr0jg`), Free plan in Frankfurt. Builds the root Dockerfile from GitHub `DafinaRushiti/TravelMind`, branch `main`; auto-deploy is enabled.
- Vercel production/preview `VITE_API_URL` points to that Render origin. Supabase public configuration and the public Mapbox token are configured in Vercel. Private AI/place/photo provider keys are configured only on Render with the user's explicit authorization.
- Backend `CLIENT_URL` allows only `https://travel-mind-blond.vercel.app`. Use this canonical origin for authenticated testing; other Vercel aliases and preview origins do not pass API CORS. `NODE_ENV=production`; the local unlimited-AI account override is not deployed.
- Add `https://travel-mind-blond.vercel.app/login` and `/reset-password` to Supabase's redirect allowlist and set its Site URL to this origin. Add the frontend origin to Google's OAuth authorized JavaScript origins; its redirect URI stays the Supabase callback. Verify browser Mapbox token restrictions include the frontend origin.
- These deployments use the existing hosted development Supabase project. Signed-in hosted travel-flow checks, actual Google callback verification, backup/restore evidence and remaining responsive/device checks are still release tasks. Render Free sleeps when inactive; allow for startup delay on the first request.

Verified on 2026-09-29 for commit `0b2e578`: Render deployment `dep-dattt26k1f9s739kr350` is live and Vercel deployment `dpl_G5uYtxUHqaE99gUy7YcZvtCaLFWg` is READY. Frontend `/`, `/login`, and `/ai-guide` return the SPA with HTTP 200. A real headless Edge browser renders login and Continue with Google without page errors; its JavaScript bundle contains the Render API URL. Backend `/api/health` returns 200, unauthenticated `/api/trips` returns 401, authorized-origin bearer preflight returns 204 with the exact allowed origin, and an untrusted origin receives no CORS permission. This is deployment/basic authentication-boundary evidence, not a signed-in saved-trip or live Google login check.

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
`client/vercel.json` rewrites direct React Router paths to `index.html`. Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_MAPBOX_ACCESS_TOKEN` separately for production; use a public browser Mapbox token restricted to the production frontend origin. Do not reuse local or staging Supabase projects for production data.

## Cloud Run server

The server-focused multi-stage Docker build:

- installs from the root lockfile with `npm ci`
- compiles the server TypeScript
- runs only production output and dependencies in the final image
- reads Cloud Run's `PORT` environment variable
- accepts traffic on `0.0.0.0`
- excludes host dependencies, tests, local caches, `.env`, and Git metadata

Push the image to Google Artifact Registry and deploy it to Cloud Run. Supply secrets through Cloud Run configuration or Google Secret Manager, never image layers.

Set `CLIENT_URL` to the production Vercel origin and configure Express CORS with an explicit allowlist. CORS is not authentication; protected endpoints must still validate Supabase sessions and authorization.
The server now sends CORS headers only for the exact `CLIENT_URL` origin; requests without an Origin header remain usable by server-side clients. Set `CLIENT_URL` to one HTTPS origin without a path. Preview domains require an explicit deployment configuration change. `Authorization` preflights are supported. Keep staging and production Cloud Run services, Supabase projects, and credentials separate.

Build from the repository root with `docker build -t travelmind-api:<version> .`. The image uses Node 22, a root-lockfile multi-stage build, a non-root runtime user, and a 5-second deadline for individual Geoapify/Mapbox/Wikimedia calls. The deployment script `scripts/deploy-cloud-run.ps1` accepts an immutable Artifact Registry image, project, region, and frontend origin. It caps Cloud Run at two instances, 20 concurrent requests each, a 120-second request timeout, 1 CPU, and 512 MiB memory. The longer request timeout leaves room for sequential, individually bounded AI and mapping calls; review actual end-to-end latency and provider quotas before increasing traffic. Provision private Supabase, Geoapify, Mapbox, and OpenRouter values in Cloud Run or Secret Manager before deploying; the script only updates the public `CLIENT_URL` value. Choose a Cloud Run region close to Supabase.

## Deployment order

1. Run `npm test` and `npm run build`.
2. Build and deploy the backend image to Cloud Run.
3. Configure Vercel's `VITE_API_URL` with the Cloud Run URL.
4. Configure Cloud Run's `CLIENT_URL` with the Vercel domain.
5. Deploy the client to Vercel.
6. Verify health, CORS, authentication, and an end-to-end API request.

The Docker and SPA configuration is implemented; deploying it and running hosted rollback/restore checks remain release tasks.

## Operational baseline and remaining release checks

CI in `.github/workflows/ci.yml` runs root tests/build and a separate local Supabase migration/RLS job. It has not yet run on GitHub; inspect the first result before deployment. The local API image builds and focused CORS/configuration tests pass.

Each API response carries a request ID. One JSON `http_request` record contains that ID, method, route template when available, status, and duration. Place/map/Wikimedia provider requests record hostname, status or network failure, attempt count, and duration. OpenRouter requests record provider, status or network failure, and duration. Automatic place-selection failures also record the request ID, search category, page offset, failure type, and provider HTTP status when available. Neither log includes raw request URLs, query strings, headers, chat text, coordinates, tokens, or provider payloads. Avoid adding such fields. Cloud Run writes stdout to Cloud Logging. Before production, set a 30-day application-log retention target on the selected log bucket and verify its actual configuration; restrict log access to operators. The existing AI conversation records remain owner-scoped in Supabase and are retained until the owner deletes their trip/account or an explicit data-retention policy is implemented; do not assume log retention deletes database conversations.

The following checks still require a deployed staging environment: migration rollout against that environment, recorded prior Cloud Run revision and Vercel deployment for application rollback, a disposable-database backup/restore drill, and smoke checks for health, direct SPA navigation, CORS, authentication, one database-backed request, and a controlled provider failure. Do not roll database migrations backward to roll back application code; apply compatible migrations before API rollout and use forward repair for schema defects.

A local restore drill on 2026-09-25 used a full custom-format `pg_dump` of the local Supabase database, restored it to a separately named disposable database with the local `supabase_admin` role, and compared application tables, public RLS policies, and trip rows (9, 11, and 67 in both). The first restore attempt as `postgres` failed on a Supabase Realtime function requiring superuser privileges; the admin-role restore passed. The disposable database and container-local dump were removed. This verifies the local restore path, not hosted export, Auth/Storage recovery, or production backup scheduling.

For the current Supabase Free project, plan a regular encrypted off-site logical export with `npx supabase db dump` and a disposable-project restore drill before production; do not assume dashboard daily backups or point-in-time recovery. Keep exported SQL outside Git and away from the client build. Confirm the restore includes application tables, functions, RLS policies, and expected row counts. Supabase Auth and Storage need separate coverage in a full recovery plan. For application rollback, record the previous image digest/Cloud Run revision and Vercel deployment before each rollout. Shift Cloud Run traffic with `gcloud run services update-traffic travelmind-api --to-revisions=<prior-revision>=100 --region=<region> --project=<project>` and promote the previous Vercel deployment; then repeat the smoke checks. Sources: [Supabase backup capabilities](https://supabase.com/docs/guides/platform/backups), [Supabase CLI backup/restore](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore), [Cloud Run rollback](https://docs.cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration).

- Validate backend environment configuration with Zod at startup. Add client public Auth/map configuration when those integrations are implemented; never expose private tokens.
- Verify the configured CORS origin, bearer Authorization preflight, and Vercel SPA fallback on the deployed domains.
- Keep development and deployed data/credentials separate. Choose compatible service regions, set Cloud Run scaling/concurrency limits, and document the runtime version and provider budgets.
- Inspect the first CI run of root tests/builds and isolated local Supabase migration/RLS tests before release.
- Follow [the migration workflow](migrations.md): apply compatible migrations once before the API rollout. Preserve compatibility with the previously deployed API/client and document application rollback separately from database recovery.
- Configure an available backup/export strategy and verify restoration on a disposable database before relying on it. Record the plan's actual capabilities rather than assuming point-in-time recovery.
- Check that structured logs retain only the safe fields described above and configure the stated log retention target in the actual Cloud Logging bucket.
- Set application deadlines below the hosting request timeout. Cloud Run can return a timeout while container code continues running, so timeout/cancellation and transaction outcome handling belong in the application. Avoid essential background work after sending a response. See [Cloud Run timeout behavior](https://docs.cloud.google.com/run/docs/configuring/request-timeout), checked 2026-09-22.
- Verify production health, direct frontend navigation, CORS, authentication, a database-backed operation, and a controlled provider failure after deployment. The current health endpoint proves process responsiveness only.

## Authentication callbacks for the refined UI
Supabase Auth URL Configuration must allow each deployed frontend origin with /login (signup/resend confirmation) and /reset-password (password recovery). Include http://localhost:5173/login and http://localhost:5173/reset-password for local development. Set the production Site URL to the actual frontend origin. Verify a real signup/resend and reset email after configuring the allowlist/SMTP; fixture and unit tests do not confirm email delivery. The browser handles PASSWORD_RECOVERY by opening /reset-password and requires a session before updateUser.

### Google sign-in

Login and registration offer **Continue with Google** through Supabase `signInWithOAuth`. The browser returns to its own origin's `/login`; the existing session listener opens the signed-in dashboard. Email/password authentication remains available. This client implementation does not enable the provider automatically.

1. In Google Cloud, configure the OAuth consent screen and create a **Web application** OAuth client. Use only the basic identity scopes (openid, email, profile). Add the actual frontend origin and `http://localhost:5173` to authorized JavaScript origins.
2. Add the callback shown by Supabase's Google provider settings to Google's authorized redirect URIs. For the currently linked development project it is `https://wrwnrvmvimmtpcryfrqt.supabase.co/auth/v1/callback`. A local Supabase instance uses its own callback, normally `http://127.0.0.1:54321/auth/v1/callback`; hosted and local Auth are separate configurations.
3. In Supabase Dashboard → Authentication → Providers → Google, enable the provider and enter the Google client ID and secret. Keep the secret in provider configuration; never add it to browser environment variables or Git. For local Supabase, configure `[auth.external.google]` with `enabled = true`, the client ID, and `secret = "env(SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET)"` before restarting local services.
4. Allow each frontend `/login` URL under Supabase Authentication → URL Configuration and set the production Site URL. For local Vite, allow `http://localhost:5173/login`.
5. Verify a real Google login, dashboard access, an owner-scoped saved trip, refresh, and sign-out on the target environment. Provider setup and this live verification remain pending; mocked tests only verify the client request, error handling, and callback cancellation.

See [Supabase Google provider setup](https://supabase.com/docs/guides/auth/social-login/auth-google) and [the OAuth browser API](https://supabase.com/docs/reference/javascript/auth-signinwithoauth).

## Google place-photo cards (optional, checked locally 2026-09-30)

Use `GOOGLE_PLACES_API_KEY` in the backend runtime for Places API (New) matching and `VITE_GOOGLE_MAPS_API_KEY` in the frontend build for the standard Places UI Kit. The latter is a public browser key: restrict HTTP referrers to the actual Vercel/custom domain and allowed localhost origins, and restrict its APIs to the required Maps JavaScript/Places UI Kit services. Keep the private backend key API-restricted to Places API (New). Enable the required APIs and billing in Google Cloud. Rebuild the frontend after changing its variable. Existing local keys were tested; hosted keys/referrer restrictions and quotas were not changed by this implementation.

The standard UI Kit card is compatible with Mapbox and includes Google's gallery and attribution. Do not replace it with raw Google photo URLs in Mapbox popups, hide attribution, persist photos, or use the advanced Pro component without a separate cost decision. No database migration is needed.

As checked on Google's current price list: Text Search Pro has 5,000 free monthly calls and standard Places UI Kit Query has 10,000. This integration uses these two SKUs, not the separate Place Photos endpoint. Free usage is aggregated across projects on the billing account. Before production activation, review existing monthly usage and set the relevant Google Cloud quota limits where available. Conservative daily budgets of 100 matching searches and 250 UI Kit queries would fit these allowances over 31 days if no other project consumes them; a per-minute quota or budget alert does not impose that monthly ceiling. If only per-minute limits are available, do not claim a guaranteed zero-cost deployment without a durable usage gate. The code's 100-search/day guard resets with the process and is only an extra burst safeguard. Widget loads and gallery interactions are governed by Google billing. Leave the browser Google key unset if cost controls cannot be configured; Commons fallback remains functional.

Sources: [Google pricing](https://developers.google.com/maps/billing-and-pricing/pricing), [usage and quotas](https://developers.google.com/maps/documentation/javascript/usage-and-billing), [Places UI Kit billing](https://developers.google.com/maps/documentation/javascript/places-ui-kit/overview).

## Journey adaptation, optional origins, and photo cache rollout

The additive migrations `20260927120000_pexels_photo_cache.sql`, `20260927121000_trip_origins.sql`, `20260927122000_journey_adaptation_guard.sql`, and `20260927123000_fix_journey_adaptation_match.sql` passed local application and focused RLS/progress tests. All four were applied to linked hosted development Supabase on 2026-09-27; a follow-up dry run reported no pending migrations. Deploy the matching API before testing the new flows in the hosted app. The shared Pexels metadata cache also needs `SUPABASE_SERVICE_ROLE_KEY` in the **server runtime only**; never put it in a `VITE_` variable or Git. Without it, attributed images still use the existing per-instance memory cache. Verify an owned origin, a journey-only revision, and photo-cache hits across API instances before marking those phase tasks complete.
