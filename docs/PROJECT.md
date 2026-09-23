# TravelMind Project

## Current scope

- `client`: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, and TanStack Query
- `server`: Node.js, TypeScript, Express, Zod, dotenv, and CORS
- Jest testing in both workspaces
- `GET /api/health` as the initial server endpoint

Phase 3's profile, trip-planning, and Geoapify-favorites tables are in place with constraints and RLS; all three migrations passed local replay/tests and were applied to hosted TravelMind on 2026-09-23. Direct table writes to trips, days, items, and favorites remain closed to ordinary users. Client-side Supabase authentication and protected routes work; the user confirmed hosted signup, email confirmation, and login. The profile page and Express profile endpoints pass local real-token tests. Geoapify Free is selected for saved POIs under ADR 0004, while Mapbox remains for maps/routing. Phase 4 trip and itinerary CRUD, local visit times/durations/notes, and atomic item moving/reordering work through Express and locally tested database RPCs; all Phase 4 migrations are applied to hosted TravelMind. Phase 5 includes authenticated destination/POI searches, live Mapbox maps on the dashboard, Explore, and trip details, owner-scoped saved places, and verified place-backed itinerary stops. Mapbox interaction and provider failure behavior pass mocked tests; a signed-in browser smoke check of real map rendering remains for product polish. OpenRouter and AI are not implemented yet.

## Root commands

```bash
npm install
npm run dev
npm test
npm run build
```

After `npx supabase start`, run the separate local RLS suite with the PowerShell commands in `docs/migrations.md`; it is intentionally not part of ordinary `npm test`.

The client runs on `http://localhost:5173`; the server defaults to `http://localhost:3000`.

Environment files are workspace-specific: `client/.env` for Vite's public `VITE_` variables, `server/.env` for Express, and the root `.env` for the private PostgreSQL tooling URL only. All three are ignored by Git; use the matching `.env.example` files as templates. See `docs/migrations.md` for the direct-connection limitations and password handling.

Explore needs a public browser Mapbox token in `client/.env` as `VITE_MAPBOX_ACCESS_TOKEN`; restart Vite after adding it. If URL-restricted, allow `http://localhost:5173`. The server's separate `MAPBOX_ACCESS_TOKEN` supports backend city search and should not be URL-restricted for browser referrers. Until the browser token is configured, Explore clearly shows a setup state and does not make search calls.

The ten UI mockups show desktop layouts. Every implemented page must also be usable on mobile and tablet; see `docs/ui-design.md` for responsive behavior and checks.

The client has a small shadcn/ui foundation in `client/components.json` and `client/src/components/ui/`. Add primitives only when a screen needs them; keep the TravelMind theme and mockups as the visual source of truth. See `docs/ui-design.md` and `docs/engineering-rules.md`.

To add a needed primitive, run `npx shadcn@latest add <component>` from `client` (or use `-c client` from the repo root). The shadcn MCP server is configured in the local Codex user profile, not committed to this repo; restart Codex to load it and check with `codex mcp list`. The current shadcn CLI declares Node.js `>=20.18.1`; upgrade Node before relying on future CLI/MCP runs if your version is older.

## Development workflow

Work in small increments, run `npm test` and `npm run build`, then usually commit and push the verified change. Repository-changing Git actions are performed when explicitly requested.

Source layout and import direction are documented in `docs/architecture.md`: server routes, middleware, services, and config; client pages, shared components, layouts, services, and lib. Add files to those existing responsibilities instead of placing new endpoints and screens at the `src` root.

## Dependency layout

Install dependencies once from the repository root. npm workspaces hoist compatible client and server packages into the root `node_modules`, while each workspace continues to own its dependency declarations in its `package.json`.

`client/node_modules/.tmp` may be created by the TypeScript build and contains build cache data, not a second client dependency installation. A missing `server/node_modules` is expected when all server packages can be resolved from the root.

For future Docker deployment, use the repository root as the build context, install from the root lockfile inside multi-stage builds, and exclude all host `node_modules` directories. The full policy is documented in section 63 of `docs/Travelmind-knowledge.md`.

## Planned hosting

- Frontend: deploy the `client` Vite workspace to Vercel.
- Backend: package the `server` Express workspace as a Docker image and deploy it to Google Cloud Run through Artifact Registry.
- Browser API URL: configure `VITE_API_URL` in Vercel with the Cloud Run HTTPS URL.
- Allowed frontend origin: configure `CLIENT_URL` in Cloud Run with the production Vercel domain.
- Secrets: keep backend secrets in Cloud Run configuration or Google Secret Manager, never in Vercel client variables or Docker image layers.

The detailed deployment topology and checklist are documented in section 64 of `docs/Travelmind-knowledge.md`. Docker configuration will be implemented as a separate task when deployment begins.

## References

- Development phases and completion checklist: `docs/phases.md`
- Architecture and integration boundaries: `docs/architecture.md`
- Engineering, testing, and Git rules: `docs/engineering-rules.md`
- UI design guide and ten screen references: `docs/ui-design.md` and `docs/references/ui-mockups/README.md`
- Deployment and workspace guidance: `docs/deployment.md`
- Implemented API contracts: `docs/api.md`
- Architectural decision records: `docs/decisions/`
- Database migration location and workflow: `docs/migrations.md` (`supabase/migrations/`)
- Verified place-data findings and Geoapify decision: `docs/place-data.md`
- Implemented database schema and RLS: `docs/database.md`
- Complete original brief: `docs/Travelmind-knowledge.md`
- Primary dashboard layout reference: `docs/references/dashboard-reference.png` (use `docs/references/ui-mockups/04-dashboard.png` for TravelMind styling)
