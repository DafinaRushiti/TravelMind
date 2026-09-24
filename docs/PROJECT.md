# TravelMind Project

## Approved product journey

AI Guide is the primary planning workspace: describe a trip, choose real places, review a schedule and map, confirm, then resume from the dashboard. Read [planning-workflow.md](planning-workflow.md) before changing trip creation, AI planning, discovery, or dashboard behavior. Manual editing remains available; Saved Places is optional. This approved direction replaces the earlier manual-first journey while preserving the existing service architecture.

The workflow is a target, not completed functionality. Phases 0–7 record implemented foundations. The dashboard now shows owned trips and real itinerary stops, but conversational AI changes, commitment-aware planning, and live end-to-end verification remain open. The existing-trip proposal generator still requires saved favorites and an existing trip/day. Follow the connected delivery order in [phases.md](phases.md).

The first responsive Guide / Plan / Map workspace slice now shows a selected existing trip's day stops, map, walking route, and exact AI proposal preview. Trip details can open the Guide with its trip/day selected. It still relies on saved favorites and an existing day; conversation-driven new-trip creation and direct POI choice remain Phase 8–10 tasks. The preview is not a persisted itinerary until the user confirms it.

Explore and Saved Places now offer direct Add to trip/day through the existing verified place endpoint. Saving to favorites is optional for that manual action. AI-generated proposals still use saved favorites; discovery without favorites, automatic trip/day creation, and dashboard selection remain open.

Saved Places now offers an optional trip-city filter while retaining the full personal collection under All saved places. The existing AI day-proposal generator uses the same verified city-area filter, so unrelated-city favorites are not suggested for a trip. This uses a nearby-coordinate area, not an exact municipal boundary or a persisted city association; direct Add to trip still needs separate destination validation.

AI Guide can now extract an unsaved new-trip brief from a description. The user can correct destination, dates, interests, pace, and fixed plans in the responsive Plan pane or discard it. This brief stays in the current browser tab; extraction alone does not create a trip or verify a destination. Persisted automatic day setup, place choice, and explicit new-trip confirmation remain open Phase 8–9 work.

The unsaved Plan preview lets the user choose a Mapbox city, verifies its timezone using Geoapify, and displays every date in the range. AI Guide can now request one bounded backend discovery tool call for that verified city, then show attributed Geoapify cards with Include, Show another, and View on map without requiring favorites. For one selected day and up to four chosen places, OpenRouter can suggest times and order using those exact re-verified IDs; Mapbox supplies a walking route when available. The user can prepare an expiring, server-verified proposal, inspect its exact contents, and explicitly confirm it to atomically create the trip, all its days, and that day's accepted stops. The new migrations passed local database tests and were applied to hosted TravelMind; signed-in live UI smoke verification remains open. The local multi-day extension lets the user generate several day schedules from verified places, edit days/times/durations, and confirm all accepted stops atomically. That migration has passed local tests but is not yet deployed to hosted TravelMind. Unplanned days start empty; route feasibility and opening hours are not yet checked. The manual My Trips create flow remains available. Existing-trip editing still exposes the stored timezone.

## Current scope

- `client`: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, and TanStack Query
- `server`: Node.js, TypeScript, Express, Zod, dotenv, and CORS
- Jest testing in both workspaces
- `GET /api/health` as the initial server endpoint

Phase 3's profile, trip-planning, and Geoapify-favorites tables are in place with constraints and RLS; all three migrations passed local replay/tests and were applied to hosted TravelMind on 2026-09-23. Direct table writes to trips, days, items, and favorites remain closed to ordinary users. Client-side Supabase authentication and protected routes work; the user confirmed hosted signup, email confirmation, and login. The profile page and Express profile endpoints pass local real-token tests. Geoapify Free is selected for saved POIs under ADR 0004, while Mapbox remains for maps/routing. Phase 4 trip and itinerary CRUD, local visit times/durations/notes, and atomic item moving/reordering work through Express and locally tested database RPCs; all Phase 4 migrations are applied to hosted TravelMind. Phase 5 includes authenticated destination/POI searches, live Mapbox maps on the dashboard, Explore, and trip details, owner-scoped saved places, and verified place-backed itinerary stops. Mapbox interaction and provider failure behavior pass mocked tests; a signed-in browser smoke check of real map rendering remains for product polish.

Real place cards and selected map places request licensed Wikimedia Commons photos through Express when a Geoapify place details media reference is available; missing photos use a fallback. Phase 6 includes on-demand Mapbox walking routes for the selected trip day, with real line geometry, distance, duration, and an optional user-selected walking limit checked against that distance. Matrix and optimization calls are not needed for the current user-ordered itinerary; revisit them if the product starts comparing candidate stops or reordering routes. Phase 7 now includes an authenticated AI Guide page and Express chat endpoint. OpenRouter calls use a server-only key, owner-scoped trip context, and a hosted database-backed daily/concurrency limit. Live provider use requires `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` in `server/.env`.

Image enrichment also tries a Geoapify-linked Wikidata item's Commons photo when the direct image is unavailable, with a coordinate check and Commons license/credit validation. Exact POI photos remain optional; generic search photos are not silently substituted for a named place. See `docs/place-data.md` for the source comparison and limitations.

## Root commands

```bash
npm install
npm run dev
npm test
npm run build
```

After `npx supabase start`, run the separate local RLS suite with the PowerShell commands in `docs/migrations.md`; it is intentionally not part of ordinary `npm test`.

The client runs on `http://localhost:5173`; the server defaults to `http://localhost:3000`. Vite uses a strict port so a stale process produces a clear startup error instead of silently moving the client to another URL.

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

- Approved user journey and acceptance scenarios: [planning-workflow.md](planning-workflow.md)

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
