# TravelMind Project

## Approved product journey

AI Guide is the primary planning workspace: describe a trip, choose real places, review a schedule and map, confirm, then resume from the dashboard. Read [planning-workflow.md](planning-workflow.md) before changing trip creation, AI planning, discovery, or dashboard behavior. Manual editing remains available; Saved Places is optional. This approved direction replaces the earlier manual-first journey while preserving the existing service architecture.

The workflow is implemented and locally verified through Phase 10. The dashboard shows owned trips and real itinerary stops. Signed-in mobile and desktop browser runs covered describing a trip, choosing verified places without favorites, reviewing a route, confirming, and resuming from the dashboard. The existing-trip saved-place addition generator still uses favorites; the separate saved-day revision flow can reorder, retime, shorten, or remove one to five mapped stops after exact review and confirmation. Follow [phases.md](phases.md) for release and optional-feature status.

The responsive Guide / Plan / Map workspace shows a selected trip's day stops, map, walking route, and exact AI proposal preview. Trip details can open the Guide with its trip/day selected. New-trip planning supports direct verified POI choice without favorites. The preview is not a persisted itinerary until the user confirms it. The existing saved-trip manual editor is mounted in Plan, and active journey with a sourced place explanation is in Guide. Journey migrations and signed-in local browser verification passed; hosted schema rollout is complete, while hosted app smoke verification remains a release task.

Explore, Saved Places, and trip details offer direct Add to trip/day through the same verified place endpoint. Trip details can search nearby Geoapify places without a favorite or AI request. Saving to favorites is optional for this manual action; AI-generated existing-trip proposals still use saved favorites.

Saved Places offers an optional trip-city filter while retaining the full personal collection under All saved places. The existing AI day-proposal generator uses the same verified city-area filter, so unrelated-city favorites are not suggested for a trip. This uses a nearby-coordinate area, not an exact municipal boundary or a persisted city association; direct Add to trip separately re-verifies the destination and place before writing.

AI Guide extracts an unsaved new-trip brief from a description. The user can correct destination, dates, interests, pace, and fixed plans in the Guide conversation or discard the brief. This brief stays in the current browser tab; extraction alone does not create a trip or verify a destination. Verified destination, day setup, place choice, and explicit new-trip confirmation are implemented.

The unsaved Guide flow lets the user choose a Mapbox city, verifies its timezone using Geoapify, and displays every date in the range. AI Guide can request bounded backend discovery for that city, then show attributed Geoapify cards without favorites. OpenRouter suggests times and order using re-verified place IDs; if it returns invalid output, an editable manual day draft preserves the chosen places. Mapbox supplies a walking route when available. The multi-day editor in Plan lets the user edit days, times, and suggested durations before an exact, expiring confirmation in Guide. User-reported fixed plans require a resolved date, time, verified place, and duration; the backend preserves them and labels bookings as unverified. Final review rechecks travel-time gaps and selected walking limits after edits. Opening hours remain unverified, and missing routing data is explained. The multi-day and fixed-plan migrations are applied to hosted TravelMind. The earlier signed-in mobile and desktop browser journey passed against disposable local Supabase users and live providers on 2026-09-25; the updated Guide-first layout also passed local mobile and desktop browser runs with manual recovery from invalid live AI day output. Deployment checks remain Phase 11 work. The manual My Trips create flow remains available.

## Selected redesign

The approved direction is one trip workspace with Guide / Plan / Map, evolving from conversational planning into an active local guide. See the preservation inventory in [planning-workflow.md](planning-workflow.md#approved-redesign-one-trip-workspace) and delivery tasks in Phase 12. New-trip details, verified place choices, unsaved day revisions, and exact confirmation are available in Guide, with the detailed itinerary editor in Plan. Existing services, routes, manual actions, and saved data remain available. Journey progress, sourced place guidance, and browser speech passed local end-to-end verification. Remaining-journey adaptation (P12-T10) passed live-provider local browser verification for fatigue, reported closure and reduced time at phone/tablet/desktop widths. It preserves completed progress and fixed bookings, shows exact changes and Mapbox walking for review, and requires confirmation. Hosted app smoke and physical-device travel checks remain release tasks.
Saved-trip Guide requests for place additions, day suggestions, and existing-stop changes now start in chat; the right Guide panel shows the itinerary and exact proposal review. Verified place choices page three at a time and support repeated additions beyond four stops. The older saved-day retiming endpoint supports up to five mapped stops after the local and hosted migration, and directly added places still need a visit time reviewed in Plan.

## Current scope

- `client`: React, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router, and TanStack Query
- `server`: Node.js, TypeScript, Express, Zod, dotenv, and CORS
- Jest testing in both workspaces
- `GET /api/health` as the initial server endpoint

Phase 3's profile, trip-planning, and Geoapify-favorites tables are in place with constraints and RLS; all three migrations passed local replay/tests and were applied to hosted TravelMind on 2026-09-23. Direct table writes to trips, days, items, and favorites remain closed to ordinary users. Client-side Supabase authentication and protected routes work; the user confirmed hosted signup, email confirmation, and login. The profile page and Express profile endpoints pass local real-token tests. Geoapify Free is selected for saved POIs under ADR 0004, while Mapbox remains for maps/routing. Phase 4 trip and itinerary CRUD, local visit times/durations/notes, and atomic item moving/reordering work through Express and locally tested database RPCs; all Phase 4 migrations are applied to hosted TravelMind. Phase 5 includes authenticated destination/POI searches, live Mapbox maps on the dashboard, Explore, and trip details, owner-scoped saved places, and verified place-backed itinerary stops. Mapbox interaction and provider failure behavior pass mocked tests; a signed-in browser smoke check of real map rendering remains for product polish.

Real place cards and selected map places request Pexels travel photography through Express; cards show photographer/Pexels attribution and label destination inspiration that is not verified as the exact POI. Missing photos use a neutral fallback. Phase 6 includes on-demand Mapbox walking routes for the selected trip day, with real line geometry, distance, duration, and an optional user-selected walking limit checked against that distance. Matrix and optimization calls are not needed for the current user-ordered itinerary; revisit them if the product starts comparing candidate stops or reordering routes. Phase 7 includes an authenticated AI Guide page and Express chat endpoint. OpenRouter calls use a server-only key, owner-scoped trip context, and a hosted database-backed daily/concurrency limit. Live provider use requires `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` in `server/.env`.

Pexels place-photo queries use the city/country from verified Geoapify address details, distribute results deterministically across cards, and cache them with a shorter missing-result expiry. Venue names are excluded to avoid unrelated subjects such as Aurora retrieving northern lights. These images improve visual coverage but are not evidence that a photo depicts an obscure POI. See `docs/place-data.md` for the source comparison and limitations.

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

For card photography, add `PEXELS_API_KEY` to `server/.env` and restart the server. The key stays on Express; the browser receives only the selected image and attribution metadata. No database migration is needed.

The ten UI mockups show desktop layouts. Every implemented page must also be usable on mobile and tablet; see `docs/ui-design.md` for responsive behavior and checks.

The client has a small shadcn/ui foundation in `client/components.json` and `client/src/components/ui/`. Add primitives only when a screen needs them; keep the TravelMind theme and mockups as the visual source of truth. See `docs/ui-design.md` and `docs/engineering-rules.md`.

To add a needed primitive, run `npx shadcn@latest add <component>` from `client` (or use `-c client` from the repo root). The shadcn MCP server is configured in the local Codex user profile, not committed to this repo; restart Codex to load it and check with `codex mcp list`. The current shadcn CLI declares Node.js `>=20.18.1`; upgrade Node before relying on future CLI/MCP runs if your version is older.

## Development workflow

Work in small increments, run `npm test` and `npm run build`, then usually commit and push the verified change. Repository-changing Git actions are performed when explicitly requested.

Source layout and import direction are documented in `docs/architecture.md`: server routes, middleware, services, and config; client pages, shared components, layouts, services, and lib. Add files to those existing responsibilities instead of placing new endpoints and screens at the `src` root.

## Dependency layout

Install dependencies once from the repository root. npm workspaces hoist compatible client and server packages into the root `node_modules`, while each workspace continues to own its dependency declarations in its `package.json`.

`client/node_modules/.tmp` may be created by the TypeScript build and contains build cache data, not a second client dependency installation. A missing `server/node_modules` is expected when all server packages can be resolved from the root.

The root Dockerfile uses the repository root as the build context, installs from the root lockfile inside multi-stage builds, and excludes all host `node_modules` directories. The full policy is documented in section 63 of `docs/Travelmind-knowledge.md`.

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

## Experience refinement (2026-09-27)
Signed-out visitors now see a public introduction. Auth includes password visibility, resend confirmation, and recovery; see deployment callback requirements. Saved-trip URLs redirect into the workspace Plan view. The responsive UI uses compact trip actions, expandable itinerary stops, numbered route markers, and complete-collection favorites search. Active journey photography is visible; sourced follow-ups remain in the mounted conversation and browser audio supports pause/resume. Existing AI planning modes, exact review, manual editing, maps, and journey operations remain available.

## Guide source coverage

P12-T17 adds a Wikipedia-first OpenRouter/Exa web-search fallback using the existing backend credentials. Source excerpts must match the stop name and city and come from matched venue websites, reviewed tourism/heritage publishers or labelled business listings. Search summaries are not used as evidence. Unsupported branch history and similar-name venues remain rejected; missing sources still show saved place details. Live multi-city checks and all unit tests/builds passed on 2026-09-27. See `place-data.md` for configuration, caching, attribution and coverage limits. Hosted rollout remains a release check.

## Confirmed day starting places

P12-T13 supports optional provider-confirmed hotels/addresses in new and saved trips. Initial descriptions can retain a starting-place request until destination verification. Users review the exact match and separately choose any return walk. Origin edits preserve draft stops and visit times, invalidate old route/confirmation data and recalculate real walking. New-trip origin snapshots save atomically with the confirmed itinerary; recovery shows the same origin and return choice. Home, workspace and legacy trip maps share the start/finish behavior. Local real-token ownership/atomic-save tests, responsive Edge fixtures and a live Milan hotel/route check passed. The migration is applied locally and to hosted development; app release smoke and real-device GPS review remain open.

Current saved-day implementation: mixed requests on selected saved days use verified Geoapify discovery and Mapbox review, and can produce a multi-day pending proposal with exact confirmation. The new schema was applied and tested locally; hosted development still needs its migration applied after explicit deployment approval. Choose with me now apportions unplanned selected places across the remaining trip days. Live Tokyo and Pristina provider checks and focused local database/browser checks passed on 2026-09-27. See docs/phases.md for remaining release verification.


## Visual Plan rollout - 2026-09-28

The user approved Phase 13 for a visual saved-trip journey. Start/Resume now targets Plan; the same journey controls appear there, and Explain this place opens Guide. Next-day journey navigation targets Plan. AI new-trip planning remains available. Timeline photos, route legs, selected-place sheets, and coordinated map layouts are subsequent increments; see phases.md and references/journey-plan-reference.md. This supersedes earlier Guide-first saved-journey entry wording.


Phase 13 latest approved saved-trip journey: Plan uses expandable inline stop cards with 48px thumbnails, a compact completion summary, and no duplicate journey panel. The active stop opens automatically; Mark visited/Skip saves completion and opens the next stop, with advancement-only recovery after a partial failure. Completed stops can be reopened. Explain this place switches to Guide with the selected stop context retained for follow-up questions; asking never confirms arrival. Existing manual edits, photo/source attribution, route services and review/confirmation remain. These instructions supersede earlier separate-card/sheet and in-card-explanation wording.

Guide panel follow-up: journey progress and arrival/visit/skip/directions controls are exclusive to Plan. Guide keeps selected-place conversation, sources, follow-up questions, and audio; no duplicate Your journey panel is shown.


P13-T3 saved Plan walking: the timeline shows real provider leg metrics from the confirmed start, between adjacent mapped stops, and back to the start only when return is selected. Origin legs are offset correctly from stopIds. Unmapped itinerary stops show unknown connections instead of borrowing a route that skips them; totals are labelled mapped walking where incomplete. Loading, no-route and retryable provider failures remain explicit. Hotel round trips with one mapped stop are supported through the existing route API.
