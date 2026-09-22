# TravelMind Development Phases

Update task checkboxes only after the work is implemented and verified. A phase is complete only when all required tasks in it are checked. Task IDs are permanent references: do not renumber existing IDs; assign a new unused ID when inserting work later.

## Phase 0 - Planning — complete

- [x] **P0-T1** Create the project brief and current-state documentation.
- [x] **P0-T2** Define the initial database schema and environment-variable plan.
- [x] **P0-T3** Record architecture, engineering, deployment, and agent guidance.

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

## Phase 2 - Dashboard UI

- [ ] **P2-T1** Create the application shell, header, and sidebar.
- [ ] **P2-T2** Create the destination hero.
- [ ] **P2-T3** Create the map placeholder and category controls.
- [ ] **P2-T4** Create recommended-place cards using clearly labeled mock data.
- [ ] **P2-T5** Create Today's Plan and AI Guide panels using mock data.
- [ ] **P2-T6** Add basic desktop-first responsive behavior.
- [ ] **P2-T7** Add focused component tests and verify the build.

## Phase 3 - Supabase and authentication

- [ ] **P3-T1** Create and document the Supabase project and migrations.
- [ ] **P3-T2** Create the initial tables and constraints.
- [ ] **P3-T3** Enable and test Row Level Security policies.
- [ ] **P3-T4** Implement registration, login, logout, and persistent sessions.
- [ ] **P3-T5** Implement protected routes and profile management.
- [ ] **P3-T6** Add authentication and authorization tests.
- [ ] **P3-T7** Create `docs/database.md` from the implemented schema, migrations, relationships, and RLS policies.

## Phase 4 - Trip planning without AI

- [ ] **P4-T1** Implement trip CRUD.
- [ ] **P4-T2** Implement trip days and itinerary-item CRUD.
- [ ] **P4-T3** Support visit times, duration, and notes.
- [ ] **P4-T4** Support removing, moving, and reordering itinerary items.
- [ ] **P4-T5** Add validation, authorization, loading, empty, and error states.
- [ ] **P4-T6** Add trip-planning tests.
- [ ] **P4-T7** Update `docs/api.md` and `docs/database.md` with the implemented trip contracts.

## Phase 5 - Mapbox places and maps

- [ ] **P5-T1** Replace the map placeholder with Mapbox GL JS.
- [ ] **P5-T2** Implement destination and place search.
- [ ] **P5-T3** Implement markers, selection, focus, and place popups.
- [ ] **P5-T4** Connect place cards and itinerary items to map selection.
- [ ] **P5-T5** Support saving and adding real places through backend services.
- [ ] **P5-T6** Add Mapbox integration tests with external calls mocked.
- [ ] **P5-T7** Update `docs/api.md` with the implemented place contracts.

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

## Phase 8 - Structured itinerary generation

- [ ] **P8-T1** Define Zod schemas for AI itinerary output.
- [ ] **P8-T2** Validate model output and business constraints.
- [ ] **P8-T3** Generate editable itineraries from real place data.
- [ ] **P8-T4** Require appropriate confirmation before persistence.
- [ ] **P8-T5** Add valid, invalid, and adversarial-output tests.
- [ ] **P8-T6** Document the implemented structured-output contract.

## Phase 9 - Controlled AI tools

- [ ] **P9-T1** Implement the approved AI tool registry.
- [ ] **P9-T2** Validate tool arguments, authentication, and authorization.
- [ ] **P9-T3** Reuse existing place, route, and trip services.
- [ ] **P9-T4** Add trip modification tools with confirmation where appropriate.
- [ ] **P9-T5** Add tool authorization and integration tests.
- [ ] **P9-T6** Document the implemented AI tools and their authorization rules.

## Phase 10 - Intelligent itinerary planning

- [ ] **P10-T1** Combine preferences, time, saved places, and real route data.
- [ ] **P10-T2** Support natural-language itinerary modifications.
- [ ] **P10-T3** Support walking, pacing, food, and proximity constraints.
- [ ] **P10-T4** Explain resulting itinerary changes to users.
- [ ] **P10-T5** Add end-to-end planning scenarios.

## Phase 11 - Product polish

- [ ] **P11-T1** Complete responsive behavior.
- [ ] **P11-T2** Complete accessibility checks.
- [ ] **P11-T3** Improve loading, error, empty, and recovery states.
- [ ] **P11-T4** Add appropriate animations without reducing usability.
- [ ] **P11-T5** Complete regression and end-to-end test coverage for the MVP.

## Phase 12 - Optional diploma features

Implement only explicitly selected items after the core system is stable.

- [ ] **P12-T1** Voice input or text-to-speech.
- [ ] **P12-T2** Weather-aware recommendations.
- [ ] **P12-T3** Trip sharing and collaboration roles.
- [ ] **P12-T4** PDF itinerary export.
- [ ] **P12-T5** Other explicitly approved diploma enhancement.
