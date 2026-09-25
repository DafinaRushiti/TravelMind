# Local browser checks

These scripts exercise local TravelMind with disposable local Supabase accounts. They refuse non-local frontend/Auth URLs and delete the accounts they create when given the local service-role key. They use live configured Mapbox, Geoapify, and OpenRouter keys on the backend; never pass those keys to the browser container.

1. Start local Supabase with `npx supabase start` and build the server from the repository root.
2. Start the server with its usual private provider variables and override `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` with the local status values. Set `CLIENT_URL=http://host.docker.internal:5173`.
3. Start Vite with `--host 0.0.0.0`; set `VITE_API_URL=http://host.docker.internal:3000`, `VITE_SUPABASE_URL=http://host.docker.internal:54321`, and `VITE_SUPABASE_PUBLISHABLE_KEY` to the local anon key. Use the normal public Mapbox browser token.
4. In PowerShell at the repository root, run:

```powershell
$localStatus = npx supabase status --output json | ConvertFrom-Json
docker run --rm -e "LOCAL_SUPABASE_SERVICE_ROLE_KEY=$($localStatus.SERVICE_ROLE_KEY)" -v "${PWD}:/work" -w /work mcr.microsoft.com/playwright:v1.55.0-noble node e2e/local-browser-smoke.cjs
docker run --rm -e "LOCAL_SUPABASE_SERVICE_ROLE_KEY=$($localStatus.SERVICE_ROLE_KEY)" -v "${PWD}:/work" -w /work mcr.microsoft.com/playwright:v1.55.0-noble node e2e/local-planning-flow.cjs
docker run --rm -e TRAVELMIND_WIDTH=1365 -e "LOCAL_SUPABASE_SERVICE_ROLE_KEY=$($localStatus.SERVICE_ROLE_KEY)" -v "${PWD}:/work" -w /work mcr.microsoft.com/playwright:v1.55.0-noble node e2e/local-planning-flow.cjs
```

Set `TRAVELMIND_SCREENSHOTS=1` in a container command to save ignored screenshots under `e2e/.artifacts/`. The scripts cover representative widths, axe-core checks, mobile menu keyboard behavior, and the signed-in new-trip journey. Provider output varies; an invalid AI day plan must recover through the manual draft and exact review. Focused Jest/database tests cover the other ownership, stale-state, and fixed-commitment scenarios.

For a small live Commons coverage sample, build the server and run `node e2e/local-photo-coverage.cjs` with the local `server/.env`. It prints names and photo availability for five Geoapify sights near each of Paris and Barcelona; it is a sample, not a full coverage metric.
