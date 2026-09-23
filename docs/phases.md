# TravelMind Development Phases

Update task checkboxes only after the work is implemented and verified. A phase is complete only when all required tasks in it are checked. Task IDs are permanent references: do not renumber existing IDs; assign a new unused ID when inserting work later.

For UI tasks across phases, use `docs/ui-design.md` to find the corresponding screen mockup and responsive requirements. Build mobile, tablet, and desktop behavior with each screen; Phase 11 is a final cross-page check. Mockups guide appearance and do not mark features implemented or change phase dependencies.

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

## Phase 6 - Routing

- [ ] **P6-T1** Implement directions and route visualization.
- [ ] **P6-T2** Calculate walking distance and travel duration with Mapbox.
- [ ] **P6-T3** Add matrix and optimization operations where justified.
- [ ] **P6-T4** Validate user walking constraints against real routing data.
- [ ] **P6-T5** Add routing-service tests.
- [ ] **P6-T6** Update `docs/api.md` with the implemented routing contracts.

## Phase 7 - Basic AI Guide

- [ ] **P7-T1** Add the backend OpenRouter service.
- [ ] **P7-T2** Implement basic text chat through the backend.
- [ ] **P7-T3** Pass controlled destination and trip context.
- [ ] **P7-T4** Add loading, error, and safe fallback behavior.
- [ ] **P7-T5** Add AI-service tests with provider calls mocked.
- [ ] **P7-T6** Update `docs/api.md` with the implemented AI chat contract.
- [ ] **P7-T7** Add bounded AI requests and atomic database-backed per-user usage/concurrency limits; test quota and provider failures.

## Phase 8 - Structured itinerary generation

- [ ] **P8-T1** Define Zod schemas for AI itinerary output.
- [ ] **P8-T2** Validate model output and business constraints.
- [ ] **P8-T3** Generate editable itineraries from real place data.
- [ ] **P8-T4** Require appropriate confirmation before persistence.
- [ ] **P8-T5** Add valid, invalid, and adversarial-output tests.
- [ ] **P8-T6** Document the implemented structured-output contract.
- [ ] **P8-T7** Implement owned, expiring proposals with exact UI confirmation, atomic application, revision checks, and duplicate-request protection.

## Phase 9 - Controlled AI tools

- [ ] **P9-T1** Implement the approved AI tool registry.
- [ ] **P9-T2** Validate tool arguments, authentication, and authorization.
- [ ] **P9-T3** Reuse existing place, route, and trip services.
- [ ] **P9-T4** Add trip modification tools with confirmation where appropriate.
- [ ] **P9-T5** Add tool authorization and integration tests.
- [ ] **P9-T6** Document the implemented AI tools and their authorization rules.
- [ ] **P9-T7** Route persisted AI changes through proposal confirmation; test unauthorized, stale, repeated, and adversarial tool requests.

## Phase 10 - Intelligent itinerary planning

- [ ] **P10-T1** Combine preferences, time, saved places, and real route data.
- [ ] **P10-T2** Support natural-language itinerary modifications.
- [ ] **P10-T3** Support walking, pacing, food, and proximity constraints.
- [ ] **P10-T4** Explain resulting itinerary changes to users.
- [ ] **P10-T5** Add end-to-end planning scenarios.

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

## Phase 12 - Optional diploma features

Implement only explicitly selected items after the core system is stable.

- [ ] **P12-T1** Voice input or text-to-speech.
- [ ] **P12-T2** Weather-aware recommendations.
- [ ] **P12-T3** Trip sharing and collaboration roles.
- [ ] **P12-T4** PDF itinerary export.
- [ ] **P12-T5** Other explicitly approved diploma enhancement.
