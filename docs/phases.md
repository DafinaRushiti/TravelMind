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

## Phase 8 - Structured itinerary generation — implemented and locally verified

- [x] **P8-T1** Define Zod schemas for AI itinerary output.
- [x] **P8-T2** Validate model output and business constraints.
- [x] **P8-T3** Generate editable itineraries from real place data.
  - Verified: AI Guide can generate day schedules from re-verified Geoapify places without favorites, collect them across several trip days, and let the user edit each stop's day, local time, duration, or removal. The backend re-verifies the final places and dates, then stores an exact owner-scoped multi-day proposal; explicit confirmation atomically creates all days and accepted stops. Local migration, schema lint, real-token ownership/rollback/retry tests, focused API and client tests, and builds pass. Migration `20260924190000_ai_multi_day_trip_proposals.sql` was applied to linked hosted TravelMind on 2026-09-24; a follow-up dry run found no pending migrations. Commitment handling and travel-time feasibility remain Phase 10 tasks.
- [x] **P8-T4** Require appropriate confirmation before persistence.
- [x] **P8-T5** Add valid, invalid, and adversarial-output tests.
- [x] **P8-T6** Document the implemented structured-output contract.
- [x] **P8-T7** Implement owned, expiring proposals with exact UI confirmation, atomic application, revision checks, and duplicate-request protection.
- [x] **P8-T8** Define and validate structured planning context for destination, dates, selected day, preferences, and user-reported fixed commitments; extract it from conversation, ask focused clarifications, and support visible correction.
  - Verified: the backend validates real dates and an in-range selected day, carries a user-corrected brief through follow-up extraction, and asks specific missing-detail questions without inventing an unstated trip year. AI Guide shows the clarification exchange and editable brief; the selected day stays synchronized with the verified destination's day preview. Fixed plans remain labeled as user reports and are not saved as itinerary stops. Focused server/client Jest suites and both builds pass. Commitment scheduling remains P10-T6.
- [x] **P8-T9** Build the coordinated AI Guide, itinerary preview, and map workspace using mockups 07/09 and the approved workflow; preserve trip/day selection across mobile Guide / Plan / Map tabs and render assistant formatting safely.
  - Verified: a shared context bar keeps saved trip/day selection available across Guide, Plan, and Map views; new-trip context stays visible after destination verification. Saved and included stops can focus their map marker, the map has more desktop space, and assistant replies render simple headings, lists, emphasis, code, and safe HTTP links as React text/elements. Mobile view switching retains draft input, selected day, marker focus, and pending proposals. Focused client tests (11) and production build pass. Live responsive browser review remains in P10-T5/P11-T1.
- [x] **P8-T10** Resolve destination/country/timezone from verified geographic data and preview all days in the inclusive date range; reuse this setup in the manual fallback without requiring typed IANA zones or individual day creation.
  - Verified: AI Guide and manual My Trips creation share a city/timezone and inclusive-day preview; manual submission re-verifies the city and atomically creates all days. Local database tests, Jest, builds, and the linked migration rollout passed. Existing-trip editing still exposes the stored timezone; AI-guided trip confirmation is verified under P9-T9.
- [x] **P8-T11** Verify proposal database ownership, rollback, expiry, stale edits, and duplicate confirmation; test the UI confirmation flow, verify migrations locally, and roll out verified migrations to the linked environment with documented status.
- [x] **P8-T12** Define and implement preview lifecycle: unsaved/saving/saved/error states, discard handling, recovery/expiry, and exact confirmation targets for both new trips and existing-trip changes; document what survives refresh.
  - Verified: both confirmation flows distinguish unsaved preview, pending save, applied result, errors, and expiry. The tab stores only owner-scoped proposal IDs; after refresh, Guide checks the server's exact owned snapshot and status before offering confirmation. Existing-trip recovery includes the saved-place names and day dates for review. Expired proposals cannot be confirmed, repeated or uncertain applies can be checked, and discard clears the local recovery target. Conversation, brief, place choices, and unprepared previews remain tab-local and are lost on refresh. Focused client tests (16), server route tests (2), and both builds pass.

## Phase 9 - Controlled AI tools — complete

- [x] **P9-T1** Implement the approved AI tool registry.
- [x] **P9-T2** Validate tool arguments, authentication, and authorization.
- [x] **P9-T3** Reuse existing place, route, and trip services.
  - Verified: the allowlisted read-only registry exposes bounded destination discovery and walking-route calculation. Strict Zod schemas reject unknown/duplicate arguments, authenticated context is mandatory, Mapbox destinations and Geoapify place IDs are re-verified, and execution delegates to the existing preview, place, and routing services. Focused registry, route integration, and provider-boundary tests pass.
- [x] **P9-T4** Add trip modification tools with confirmation where appropriate.
  - Verified: with an owned trip/day selected, AI Guide can request one bounded saved-place addition proposal. The backend validates the candidate, trip revision, destination area, and schedule, then shows the exact pending proposal in the Plan pane. Only a separate user confirmation applies it. Focused server suites passed (19 tests across `ai.test.ts`, `ai-service.test.ts`, and `ai-tool-service.test.ts`); the Guide suite passed (8 tests). Proposal confirmation safeguards are verified under P9-T7; saved-day natural-language revisions are covered under P10-T2 and a live model smoke test remains P10-T5.
- [x] **P9-T5** Add tool authorization and integration tests.
  - Verified: focused service tests cover authenticated context, strict arguments, stale revision, unrelated day, out-of-city favorite, and proposal-only behavior. A direct chat-tool-to-preview API test confirms the exact pending proposal without applying it; a local real-token database test proves cross-user denial and owner-only proposal access. Focused Jest and local Supabase suites pass.
- [x] **P9-T6** Document the implemented AI tools and their authorization rules.
  - Verified: `docs/api.md` lists each allowlisted tool, Zod argument/ownership/provider checks, proposal-only write behavior, the separate explicit apply endpoint, and bounded discovery/proposal chat invocation.
- [x] **P9-T7** Route persisted AI changes through proposal confirmation; test unauthorized, stale, repeated, and adversarial tool requests.
  - Verified: the P9 controlled chat change tool creates only a pending saved-place addition proposal. The separate authenticated apply endpoint performs the write after explicit review; the database checks ownership, expiry, and trip revision and returns the recorded result on retry. Focused service/route tests (24) reject forged trip/day/favorite/revision fields, extra arguments, malformed JSON, prohibited apply calls, and multiple tool calls before tool execution. Real-token local database tests (3) cover foreign-user denial, no write before confirmation, exact owner apply, repeat-safe retry, stale/expired rejection, and direct-write denial. Server build passed. The separate saved-day revision flow is covered under P10-T2.
- [x] **P9-T8** Discover verified destination POIs through backend tools and present a bounded set of cards with Include, Show another, and View on map; support users with no saved favorites and retain candidate provenance.
  - Verified: for a re-verified unsaved city, OpenRouter can request one allowlisted, read-only discovery call; the backend rejects changed city/date arguments, executes Geoapify search, and returns attributed real-place cards to Guide. Include, Show another, and View on map work without favorites; selected places feed the existing one-day preview and proposal path. Mocked provider, route, UI, serial workspace Jest, and production build checks pass. Live provider/browser smoke remains in P10-T5; no model text is trusted as a POI ID.
- [x] **P9-T9** Extend confirmed proposals to create a trip, its days, and accepted stops atomically through shared services; record the created trip ID for repeat-safe confirmation and test ownership, validation, rollback, and retries.
  - Verified: owner-scoped, expiring one-day and multi-day proposals record exact server-verified plans. Explicit confirmation atomically creates the trip, all dates, and accepted stops; the created trip ID is returned on repeat confirmation. On 2026-09-24, focused confirmation/recovery client tests (7), API tests (6), and signed-in local real-token database tests (6) passed, covering ownership, validation rejection, idempotence, expiry, and rollback. A signed-in hosted API smoke check with real Mapbox/Geoapify places verified pending review, two saved days/stops, repeat-safe confirmation, and cleanup. A React confirmation UI integration check exercised its prepare and confirm buttons against the real API and hosted database, verified the saved-trip link and exact stops, and cleaned up. Hosted checks found no disposable smoke trips/users afterward. All migrations are deployed with none pending; a full browser journey remains P10-T5.
- [x] **P9-T10** Support direct Add to trip/day from Explore, Saved Places, and the trip workspace using shared place services; keep Save for later separate and preserve manual planning when AI is unavailable.
  - Verified: Explore and Saved Places keep Add to trip separate from Save for later, and their chooser now loads every owned trip page. Trip details can find nearby verified Geoapify places by category and add one directly to the selected day without a favorite or AI request; manual activity entry remains available. All three flows use the same owner-scoped place-add service, which rechecks provider details and the trip destination before an atomic revision-checked insert. Focused client tests (9), place route tests (4), and a real-token local database test cover direct addition, pagination, ownership, stale revision, out-of-city rejection, and persistence after unsaving a favorite. Client and server builds pass.

## Phase 10 - Intelligent itinerary planning

- [x] **P10-T1** Combine preferences, time, discovered real places, optional saved places, and real route data.
  - Verified: the unsaved day planner accepts preferences and a time window, uses destination-verified Geoapify discovery choices or optional nearby saved Geoapify places, re-verifies every selected place, and displays the Mapbox walking route with the proposed schedule. Focused planning service/API/UI tests and client/server builds passed. The optional saved-place picker currently shows the first favorites page; no favorite is required.
- [x] **P10-T2** Support natural-language itinerary modifications.
  - Verified: unsaved day previews and owned saved days accept requests to change visit order, time, duration, or remove stops. The backend restricts output to verified/owned stop IDs. Saved-day edits create an owner-scoped, expiring proposal; only separate confirmation atomically applies its exact snapshot. The focused API, UI, and real-token local database tests cover ownership, stale/expired state, repeat confirmation, reordering, removal, and direct-write denial. Saved-day AI revisions are currently limited to one to four mapped, scheduled stops; other stops remain manually editable. Fixed-commitment handling remains P10-T6.
- [x] **P10-T3** Support walking, pacing, food, and proximity constraints.
  - Verified: both draft-day planning and saved-day revision accept pace, day window, verified food-stop, total walking, and between-stop limits. The backend validates schedule and food constraints and rejects missing or over-limit Mapbox routes when walking limits are specified. Focused service/API tests cover invalid schedules and an over-limit route. Full travel-time gap feasibility remains P10-T7.
- [x] **P10-T4** Explain resulting itinerary changes to users.
  - Verified: draft and saved-day revisions show deterministic before/after explanations for removed stops, changed times/durations, and reordered visits. Saved-day review also lists the exact remaining order, removed names, route distance/time when available, and opening-hours uncertainty; refresh recovery reloads the owner-scoped proposal before confirmation. Focused UI and API tests passed.
- [ ] **P10-T5** Add end-to-end planning scenarios.
  - Progress: focused draft and saved-day API/UI scenarios cover revision, invalid allowed IDs, constraint validation, over-limit walking rejection, fixed-plan choice, travel-time conflicts, confirmation recovery, and real-token database ownership, stale/expired state, and idempotence. A live backend provider check on 2026-09-25 resolved Barcelona with Mapbox, found real Geoapify sights, and returned a Mapbox walking route. The complete authenticated mobile/desktop browser journey remains open; headless Chrome and Edge exited before creating a debugging target in this environment.
- [x] **P10-T6** Preserve user-reported fixed commitments during generation and edits; resolve ambiguous dates/times/places, detect conflicts, and require user choice before moving a fixed stop. Never imply a booking was verified or made.
  - Verified: the brief requires a resolved date/time, selected verified place, and duration before generation. Model output and final multi-day proposals preserve those exact stops; confirmation marks them in saved items. Draft editing, saved-day AI revision, and manual trip-detail changes require an explicit choice to move or remove a fixed stop. Known route conflicts are rejected; no booking is claimed. Focused UI/API and local real-token proposal tests, builds, and the hosted migration dry run pass. Migration `20260925100000_fixed_trip_commitments.sql` was applied to linked hosted TravelMind on 2026-09-25.
- [x] **P10-T7** Check proposed schedules with Mapbox travel times/distances and walking limits; distinguish suggested visit durations from verified facts and explain unavailable opening hours or routing data.
  - Verified: draft generation, saved-day revision, and final multi-day review compare Mapbox walking legs to available time gaps, reject known conflicts, and recheck selected walking limits after manual edits. Recovered proposal review recalculates and shows its route status after refresh. Missing routes and unverified opening hours/bookings are explained. Focused service/API/UI tests and client/server builds pass.
- [x] **P10-T8** Replace sample dashboard trip/guide content with owned real trips, destination-local today/upcoming selection, a trip switcher, today's stops/map/route, and empty/draft states; test overlapping trips, timezone boundaries, completed exclusions, and manual-status independence per the workflow.
  - Verified: the dashboard loads owned trips and itinerary stops, chooses current/future/draft trips by destination-local date, offers an explicit trip switcher, shows the selected day's map and Mapbox route where available, and removes all sample trip/guide content. Automated tests cover timezone rollover, overlapping trips, completed exclusions, status independence, switching without mixed stops, real route display, and empty-account states. Client tests and build pass. Signed-in browser visual verification remains part of P10-T5/P11 polish, not this implementation task.
- [x] **P10-T9** Connect dashboard, My Trips, trip details, and AI Guide with Continue planning and retained trip/day context; simplify the trip layout around the itinerary and map, with occasional edits in contextual controls.
  - Verified: dashboard and My Trips link to AI Guide for the selected trip; dashboard, trip details, and Guide pass the selected day through their URLs. Trip details now gives the itinerary and map more space and folds optional stop controls into a contextual disclosure. Focused dashboard, trip-details, and My Trips tests plus the client build pass. The full mobile/desktop browser journey remains P10-T5.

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
- [ ] **P12-T6** Explore a chat-led trip creation flow: let a user ask AI Guide to plan the trip, receive small sets of verified place and schedule options in the conversation, choose or revise them there, and save the accepted trip through the existing exact preview and explicit confirmation. Keep the Plan and Map views synchronized for detailed review and editing. Evaluate this flow against the current side-panel workflow before selecting it for implementation.
