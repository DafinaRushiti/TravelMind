# TravelMind Development Phases

Update task checkboxes only after the work is implemented and verified. A phase is complete only when all required tasks in it are checked. Task IDs are permanent references: do not renumber existing IDs; assign a new unused ID when inserting work later.

For UI tasks across phases, use `docs/ui-design.md` to find the corresponding screen mockup and responsive requirements. Build mobile, tablet, and desktop behavior with each screen; Phase 11 is a final cross-page check. Mockups guide appearance and do not mark features implemented or change phase dependencies.

## Approved workflow and next delivery order

Follow [planning-workflow.md](planning-workflow.md): describe a trip in AI Guide, choose verified places, review the schedule/map, confirm, and resume from the dashboard. Saved Places is optional and manual editing remains available. The checked tasks in Phases 0–7 describe foundations, not completion of this newly approved journey. In particular, Phase 2 delivered sample dashboard panels, not automatic real-trip selection.

Deliver the first complete journey across Phases 8–10 in this order:

1. Verify the existing proposal foundation (P8-T1–T7 and P8-T11); define planning context, destination/day setup, and confirmation/recovery (P8-T8, P8-T10, P8-T12).
2. Connect bounded discovery and routing tools with verified candidates (P9-T1–T3, P9-T8), while building the coordinated workspace (P8-T9).
3. Implement confirmed trip creation and edits, direct place additions, and authorization tests (P9-T4–T7, P9-T9–T10).
4. Integrate commitments, route feasibility, contextual changes, dashboard selection, and resumption (P10-T1–T4, P10-T6–T9).
5. Verify the full journey (P10-T5) before product-wide polish and deployment in Phase 11.

These are implementation dependencies, not permission to mark unfinished phases complete. The partial Phase 8 saved-favorites generator is a foundation; it does not satisfy the new-user journey on its own.

## Phase 0 - Planning — complete

- [x] **P0-T1** Create the project brief and current-state documentation.
- [x] **P0-T2** Define the initial database schema and environment-variable plan.
- [x] **P0-T3** Record architecture, engineering, deployment, and agent guidance.
- [x] **P0-T4** Verify architecture assumptions and document decisions, migration location, provider findings, and phased follow-up.

## Phase 1 - Project setup — complete

- [x] **P1-T1** Create the React, TypeScript, and Vite client.
- [x] **P1-T2** Create the Node.js, TypeScript, and Express server.
- [x] **P1-T3** Configure Tailwind CSS, React Router, and TanStack Query.
- [x] **P1-T4** Configure Zod, dotenv, and CORS dependencies.
- [x] **P1-T5** Create the npm-workspaces monorepo and core folders.
- [x] **P1-T6** Create `.env.example`.
- [x] **P1-T7** Add and document `GET /api/health`.
- [x] **P1-T8** Configure client and server Jest tests.
- [x] **P1-T9** Verify tests and production builds.

## Phase 2 - Dashboard UI — complete

- [x] **P2-T1** Create the application shell, header, and sidebar.
- [x] **P2-T2** Create the destination hero.
- [x] **P2-T3** Create the map placeholder and category controls.
- [x] **P2-T4** Create recommended-place cards using clearly labeled mock data.
- [x] **P2-T5** Create Today's Plan and AI Guide panels using mock data.
- [x] **P2-T6** Make the dashboard shell and panels usable on mobile, tablet, and desktop; verify navigation and no horizontal page overflow.
- [x] **P2-T7** Add focused component tests and verify the build.

## Prerequisite - Before Phase 3 place-related schema

Complete this evaluation before finalizing provider-derived fields in P3-T10 and creating the corresponding tables in P3-T2. Phase 2 and independent authentication setup can proceed. The original task ID is preserved; map and place integration remains in Phase 5.

- [x] **P5-T8** Evaluate Geoapify Free as the preferred saved-POI candidate: check current free-plan terms, storage permissions, attribution, and quota; test restaurant/attraction coverage in two or three intended destinations; record the provider decision and permitted stored fields in `docs/place-data.md`.

## Phase 3 - Supabase and authentication — complete

- [x] **P3-T1** Create and document the Supabase project and migrations.
- [x] **P3-T2** Create the initial tables and constraints.
- [x] **P3-T3** Enable and test Row Level Security policies.
- [x] **P3-T4** Implement registration, login, logout, and persistent sessions.
- [x] **P3-T5** Implement protected routes and profile management.
- [x] **P3-T6** Add authentication and authorization tests.
- [x] **P3-T7** Create `docs/database.md` from the implemented schema, migrations, relationships, and RLS policies.
- [x] **P3-T8** Implement verified bearer-token middleware and request-scoped Supabase access per ADR 0003; test concurrent user isolation.
- [x] **P3-T9** Add local migration replay and real RLS/grant tests, including direct unauthorized Data API calls.
- [x] **P3-T10** Define timezone semantics, ownership/deletion constraints, and provider-derived schema boundaries before finalizing migrations; completing the place-related boundaries depends on the provider decision in P5-T8.
- [x] **P3-T11** Add startup environment validation and the common API error/request-ID contract.

## Phase 4 - Trip planning without AI — complete

- [x] **P4-T1** Implement trip CRUD.
- [x] **P4-T2** Implement trip days and itinerary-item CRUD.
- [x] **P4-T3** Support visit times, duration, and notes.
- [x] **P4-T4** Support removing, moving, and reordering itinerary items.
- [x] **P4-T5** Add validation, authorization, loading, empty, and error states.
- [x] **P4-T6** Add trip-planning tests.
- [x] **P4-T7** Update `docs/api.md` and `docs/database.md` with the implemented trip contracts.
- [x] **P4-T8** Implement atomic multi-row edits and trip revision checks, including rollback and stale-edit tests.
- [x] **P4-T9** Apply query invalidation, account-cache isolation, and bounded list contracts.

## Phase 5 - Mapbox places and maps — complete

Use the provider decision recorded by prerequisite P5-T8 above; it must be complete before saved-place implementation in P5-T5.

- [x] **P5-T1** Replace the map placeholder with Mapbox GL JS.
- [x] **P5-T2** Implement destination and place search.
- [x] **P5-T3** Implement markers, selection, focus, and place popups.
- [x] **P5-T4** Connect place cards and itinerary items to map selection.
- [x] **P5-T5** Support saving and adding real places through backend services.
- [x] **P5-T6** Add Mapbox integration tests with external calls mocked.
- [x] **P5-T7** Update `docs/api.md` with the implemented place contracts.
- [x] **P5-T9** Add provider deadlines, safe retry limits, cancellation behavior, and validated response handling.

## Phase 6 - Routing — complete

- [x] **P6-T1** Implement directions and route visualization.
- [x] **P6-T2** Calculate walking distance and travel duration with Mapbox.
- [x] **P6-T3** Evaluate matrix and optimization operations; neither is justified for the current user-ordered day route, so no extra provider calls are added.
- [x] **P6-T4** Validate user walking constraints against real routing data.
- [x] **P6-T5** Add routing-service tests.
- [x] **P6-T6** Update `docs/api.md` with the implemented routing contracts.

## Phase 7 - Basic AI Guide — complete

- [x] **P7-T1** Add the backend OpenRouter service.
- [x] **P7-T2** Implement basic text chat through the backend.
- [x] **P7-T3** Pass controlled destination and trip context.
- [x] **P7-T4** Add loading, error, and safe fallback behavior.
- [x] **P7-T5** Add AI-service tests with provider calls mocked.
- [x] **P7-T6** Update `docs/api.md` with the implemented AI chat contract.
- [x] **P7-T7** Add bounded AI requests and atomic database-backed per-user usage/concurrency limits; test quota and provider failures.

## Phase 8 - Structured itinerary generation

- [x] **P8-T1** Define Zod schemas for AI itinerary output.
- [x] **P8-T2** Validate model output and business constraints.
- [ ] **P8-T3** Generate editable itineraries from real place data.
  - Progress: the interim saved-place proposal generator limits candidates to the owned trip's verified destination area. New-trip AI Guide can suggest an unsaved, one-day schedule from up to four re-verified Geoapify choices without favorites; multi-day editing and confirmation remain open.
- [x] **P8-T4** Require appropriate confirmation before persistence.
- [x] **P8-T5** Add valid, invalid, and adversarial-output tests.
- [x] **P8-T6** Document the implemented structured-output contract.
- [x] **P8-T7** Implement owned, expiring proposals with exact UI confirmation, atomic application, revision checks, and duplicate-request protection.
- [ ] **P8-T8** Define and validate structured planning context for destination, dates, selected day, preferences, and user-reported fixed commitments; extract it from conversation, ask focused clarifications, and support visible correction.
  - Progress: the new-trip description now yields a validated, editable, unsaved brief for destination, date range, interests, pace, and fixed plans. Selected-day context, multi-turn clarification, and verified destination integration are still pending; do not mark this task complete yet.
- [ ] **P8-T9** Build the coordinated AI Guide, itinerary preview, and map workspace using mockups 07/09 and the approved workflow; preserve trip/day selection across mobile Guide / Plan / Map tabs and render assistant formatting safely.
- [x] **P8-T10** Resolve destination/country/timezone from verified geographic data and preview all days in the inclusive date range; reuse this setup in the manual fallback without requiring typed IANA zones or individual day creation.
  - Verified: AI Guide and manual My Trips creation share a city/timezone and inclusive-day preview; manual submission re-verifies the city and atomically creates all days. Local database tests, Jest, builds, and the linked migration rollout passed. Existing-trip editing still exposes the stored timezone; AI-guided trip confirmation remains P9-T9.
- [x] **P8-T11** Verify proposal database ownership, rollback, expiry, stale edits, and duplicate confirmation; test the UI confirmation flow, verify migrations locally, and roll out verified migrations to the linked environment with documented status.
- [ ] **P8-T12** Define and implement preview lifecycle: unsaved/saving/saved/error states, discard handling, recovery/expiry, and exact confirmation targets for both new trips and existing-trip changes; document what survives refresh.

## Phase 9 - Controlled AI tools

- [ ] **P9-T1** Implement the approved AI tool registry.
- [ ] **P9-T2** Validate tool arguments, authentication, and authorization.
- [ ] **P9-T3** Reuse existing place, route, and trip services.
- [ ] **P9-T4** Add trip modification tools with confirmation where appropriate.
- [ ] **P9-T5** Add tool authorization and integration tests.
- [ ] **P9-T6** Document the implemented AI tools and their authorization rules.
- [ ] **P9-T7** Route persisted AI changes through proposal confirmation; test unauthorized, stale, repeated, and adversarial tool requests.
- [ ] **P9-T8** Discover verified destination POIs through backend tools and present a bounded set of cards with Include, Show another, and View on map; support users with no saved favorites and retain candidate provenance.
  - Progress: AI Guide fetches bounded Geoapify places around a re-verified Mapbox city, browses attributed cards, includes/removes choices in a tab-only preview, and views candidates on the map without saved favorites. Selected places can now feed a re-verified one-day AI schedule and Mapbox route. The discovery call is not yet an AI-invoked tool, and selected places are not persisted; keep this task open.
- [ ] **P9-T9** Extend confirmed proposals to create a trip, its days, and accepted stops atomically through shared services; record the created trip ID for repeat-safe confirmation and test ownership, validation, rollback, and retries.
  - Progress: a new owner-scoped, expiring proposal records the exact server-verified one-day plan. Explicit confirmation atomically creates the trip, all dates, and accepted stops; the created trip ID is recorded for repeat-safe retries. Local real-token tests cover ownership, validation rejection, and idempotence, and the migrations are deployed to hosted TravelMind. Keep this task open pending expiry/rollback edge-case coverage and a signed-in live confirmation smoke check.
- [ ] **P9-T10** Support direct Add to trip/day from Explore, Saved Places, and the trip workspace using shared place services; keep Save for later separate and preserve manual planning when AI is unavailable.

## Phase 10 - Intelligent itinerary planning

- [ ] **P10-T1** Combine preferences, time, discovered real places, optional saved places, and real route data.
- [ ] **P10-T2** Support natural-language itinerary modifications.
- [ ] **P10-T3** Support walking, pacing, food, and proximity constraints.
- [ ] **P10-T4** Explain resulting itinerary changes to users.
- [ ] **P10-T5** Add end-to-end planning scenarios.
- [ ] **P10-T6** Preserve user-reported fixed commitments during generation and edits; resolve ambiguous dates/times/places, detect conflicts, and require user choice before moving a fixed stop. Never imply a booking was verified or made.
- [ ] **P10-T7** Check proposed schedules with Mapbox travel times/distances and walking limits; distinguish suggested visit durations from verified facts and explain unavailable opening hours or routing data.
- [ ] **P10-T8** Replace sample dashboard trip/guide content with owned real trips, destination-local today/upcoming selection, a trip switcher, today's stops/map/route, and empty/draft states; test overlapping trips, timezone boundaries, completed exclusions, and manual-status independence per the workflow.
- [ ] **P10-T9** Connect dashboard, My Trips, trip details, and AI Guide with Continue planning and retained trip/day context; simplify the trip layout around the itinerary and map, with occasional edits in contextual controls.

P10-T5 acceptance includes the complete describe → choose → review route → confirm → dashboard journey with no saved favorites, focused natural-language changes, fixed commitments, manual recovery, provider failure, stale/duplicate confirmation, and cross-user denial. Verify mobile and desktop behavior and record a live provider smoke check. API/schema changes require corresponding documentation and migration tests as they are implemented.

## Phase 11 - Product polish

- [ ] **P11-T1** Audit and refine responsive behavior across all implemented pages and representative device widths.
- [ ] **P11-T2** Complete accessibility checks.
- [ ] **P11-T3** Improve loading, error, empty, and recovery states.
- [ ] **P11-T4** Add appropriate animations without reducing usability.
- [ ] **P11-T5** Complete regression and end-to-end test coverage for the MVP.
- [ ] **P11-T6** Before first deployment, configure CI for root tests/builds and isolated migration/RLS verification.
- [ ] **P11-T7** Implement deployment configuration, CORS allowlist, SPA fallback, environment separation, and scaling limits.
- [ ] **P11-T8** Verify migration rollout, application rollback, database backup/restore, and deployed smoke checks.
- [ ] **P11-T9** Add structured redacted logs, provider usage diagnostics, and documented retention.
- [ ] **P11-T10** Enrich real place cards and selected map places with correctly matched, licensed images, attribution, loading/fallback states, and bounded caching; show ratings only after selecting a provider whose rating data and terms are documented. The Commons-linked first slice is implemented, but broader verified photo coverage and a signed-in visual check are still needed.
  - Progress: added a Geoapify-linked Wikidata `P18` Commons fallback with coordinate and license checks. Keep this task open pending live coverage and visual review; ratings remain unimplemented.

## Phase 12 - Optional diploma features

Implement only explicitly selected items after the core system is stable.

- [ ] **P12-T1** Voice input or text-to-speech.
- [ ] **P12-T2** Weather-aware recommendations.
- [ ] **P12-T3** Trip sharing and collaboration roles.
- [ ] **P12-T4** PDF itinerary export.
- [ ] **P12-T5** Other explicitly approved diploma enhancement.
