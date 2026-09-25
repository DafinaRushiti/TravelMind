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

## Phase 8 - Structured itinerary generation — complete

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

## Phase 10 - Intelligent itinerary planning — complete

Status: complete on 2026-09-25. The live model can still return an invalid day plan; the user can keep verified place choices and finish through an editable manual draft and the same exact server review.

- [x] **P10-T1** Combine preferences, time, discovered real places, optional saved places, and real route data.
  - Verified: the unsaved day planner accepts preferences and a time window, uses destination-verified Geoapify discovery choices or optional nearby saved Geoapify places, re-verifies every selected place, and displays the Mapbox walking route with the proposed schedule. Focused planning service/API/UI tests and client/server builds passed. The optional saved-place picker currently shows the first favorites page; no favorite is required.
- [x] **P10-T2** Support natural-language itinerary modifications.
  - Verified: unsaved day previews and owned saved days accept requests to change visit order, time, duration, or remove stops. The backend restricts output to verified/owned stop IDs. Saved-day edits create an owner-scoped, expiring proposal; only separate confirmation atomically applies its exact snapshot. The focused API, UI, and real-token local database tests cover ownership, stale/expired state, repeat confirmation, reordering, removal, and direct-write denial. Saved-day AI revisions are currently limited to one to four mapped, scheduled stops; other stops remain manually editable. Fixed-commitment handling remains P10-T6.
- [x] **P10-T3** Support walking, pacing, food, and proximity constraints.
  - Verified: both draft-day planning and saved-day revision accept pace, day window, verified food-stop, total walking, and between-stop limits. The backend validates schedule and food constraints and rejects missing or over-limit Mapbox routes when walking limits are specified. Focused service/API tests cover invalid schedules and an over-limit route. Full travel-time gap feasibility remains P10-T7.
- [x] **P10-T4** Explain resulting itinerary changes to users.
  - Verified: draft and saved-day revisions show deterministic before/after explanations for removed stops, changed times/durations, and reordered visits. Saved-day review also lists the exact remaining order, removed names, route distance/time when available, and opening-hours uncertainty; refresh recovery reloads the owner-scoped proposal before confirmation. Focused UI and API tests passed.
- [x] **P10-T5** Add end-to-end planning scenarios.
  - Verified: focused draft and saved-day API/UI and real-token database scenarios cover revision, fixed plans, provider/constraint failures, travel-time conflicts, stale/expired state, duplicate confirmation, and cross-user denial. Containerized Chromium completed the signed-in describe → verify Barcelona → choose two real Geoapify places without favorites → review a Mapbox walking route → confirm → dashboard → trip details journey at 360 px and 1365 px against disposable local Supabase users. Live OpenRouter twice returned invalid day-plan output; the new manual draft preserved choices and reached exact backend review and save. A rendered Mapbox canvas, route summary, saved stops, and owner-scoped cleanup were verified. Repeatable local browser scripts live in `e2e/`.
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

- [x] **P11-T1** Audit and refine responsive behavior across all implemented pages and representative device widths.
  - Verified: local Chromium checked login, registration, dashboard, My Trips, Explore, Saved Places, AI Guide, and Profile at 360, 768, and 1365 px, plus populated dashboard and trip details at phone/desktop widths. No horizontal page overflow or unnamed active buttons were found. The cramped disabled mobile search field was hidden; the mobile menu remains accessible.
- [x] **P11-T2** Complete accessibility checks.
  - Verified: axe-core found no violations on public and signed-in empty screens at phone/desktop widths or populated exact review, dashboard, and trip details. A keyboard check covers mobile menu focus, Escape, and focus return. Mapbox marker button semantics and distinct sidebar landmark naming were corrected; a visible global focus ring and reduced-motion support were added. This is an automated and targeted keyboard audit, not a formal screen-reader certification.
- [x] **P11-T3** Improve loading, error, empty, and recovery states.
  - Verified: empty-account screens were visually reviewed; photo fetch failures have a retry control; invalid AI day output preserves verified choices and offers a deterministic editable manual draft. The final backend review re-verifies places, schedule, route, and walking limits. Mobile/desktop browser flows exercised that failure and recovery through a saved trip; focused photo and manual-plan tests pass.
- [x] **P11-T4** Add appropriate animations without reducing usability.
  - Verified: exact review and itinerary editor appear with a restrained 180 ms reveal; existing mobile drawer transition remains. `prefers-reduced-motion` shortens animation/transition durations, verified in Chromium during the review flow.
- [x] **P11-T5** Complete regression and end-to-end test coverage for the MVP.
  - Verified: repeatable local browser scripts cover all routed screen widths and the signed-in planning path at mobile/desktop sizes with real Mapbox, Geoapify, OpenRouter, and local Supabase; focused Jest and local RLS suites cover failure, ownership, fixed-stop, conflict, and idempotence cases. The scripts remove their disposable users. Live AI invalid-output recovery was exercised and passed; CI still runs the existing root and database suites.
- [x] **P11-T6** Before first deployment, configure CI for root tests/builds and isolated migration/RLS verification.
  - Verified: `.github/workflows/ci.yml` runs root tests/build and starts a separate local Supabase instance for the real RLS suite. A focused local schema/RLS test passed against the isolated database; first GitHub CI execution remains a release check.
- [x] **P11-T7** Implement deployment configuration, CORS allowlist, SPA fallback, environment separation, and scaling limits.
  - Verified: the root multi-stage, non-root Docker image builds; the client production build passes; Vercel has a direct-route fallback; server CORS admits only the configured origin with an Authorization preflight; a Cloud Run deployment script caps instances/concurrency/timeout and deployment docs separate public client values from server secrets. Focused CORS/configuration tests pass. Actual staging deployment remains P11-T8.
- [ ] **P11-T8** Verify migration rollout, application rollback, database backup/restore, and deployed smoke checks.
  - Progress: `supabase migration list` on 2026-09-25 showed all 17 local migration versions paired with hosted versions, including the multi-day migration. A local full PostgreSQL dump restored successfully into a separate disposable database under the Supabase admin role; source and restore each had 9 public tables, 11 public RLS policies, and 67 trip rows. The disposable database and dump were removed. Hosted backup/export, deployed staging rollback, and smoke checks remain open until Cloud Run/Vercel environments are available.
- [ ] **P11-T9** Add structured redacted logs, provider usage diagnostics, and documented retention.
  - Progress: JSON request/provider logs record safe route/status/timing and provider host/attempts without query strings or payloads; OpenRouter calls now emit status/outcome and duration without prompts, tokens, or response bodies. Five focused AI service suites (24 tests), the redaction test, and the server build pass. The deployment guide sets a 30-day application-log target and distinguishes owner-scoped conversation records. Verify the Cloud Logging bucket policy in staging before completion.
- [ ] **P11-T10** Enrich real place cards and selected map places with correctly matched, licensed images, attribution, loading/fallback states, and bounded caching; show ratings only after selecting a provider whose rating data and terms are documented.
  - Progress: Wikimedia exact-place coverage was sparse and Google Places UI Kit produced a details panel rather than a reliable card photo. The user selected broad Pexels destination imagery after reviewing the exact-photo tradeoff. Pexels returns normal landscape images searched from the place name and destination, shows photographer and Pexels links, and labels every result as travel inspiration for the destination rather than an exact POI photo. Results are cached for 24 hours with a one-hour negative expiry and the key stays on Express. A live sample returned attributed images for all five Barcelona cards tested. Focused service/client tests and both builds pass. Verify the signed-in Explore and Saved Places layouts visually before completion. Ratings remain omitted. See `docs/place-data.md`.

## Phase 12 - Optional diploma features

Implement only explicitly selected items after the core system is stable.

- [ ] **P12-T1** Voice input or text-to-speech.
- [ ] **P12-T2** Weather-aware recommendations.
- [ ] **P12-T3** Trip sharing and collaboration roles.
- [ ] **P12-T4** PDF itinerary export.
- [ ] **P12-T5** Other explicitly approved diploma enhancement.
- [x] **P12-T6** Implement the selected conversational trip-creation flow in the unified Guide / Plan / Map workspace: accept dates and preferences, offer small verified place/schedule choices, support revisions, and save only through exact preview and explicit confirmation. Keep manual planning available. Explain suggestions using actual preference/place/route evidence and make the next action clear.
  - Verified 2026-09-25: Send extracts and updates trip details; verified-city questions show bounded Geoapify place choices in Guide. A draft day uses inherited interests, pace, time window, and walking limits; Revise day plan sends natural-language changes through the existing validated preview endpoint. Guide shows the resulting changes, Plan keeps detailed manual editing, Map keeps the selected route, and saving still requires exact server review and explicit confirmation. Place reasons cite a matching provider category only when supported; otherwise they show verified destination/category. The next action follows actual planning state. Six focused client suites passed (27 tests) plus the production build. Signed-in Chromium completed the new-trip journey at 360 px and 1365 px with disposable local Supabase users and live providers, including invalid AI day-output recovery, exact confirmation, dashboard/trip resumption, and accessibility checks. No migration was needed. Later active journey and app-wide navigation changes remain P12-T7–T10.
- [ ] **P12-T7** Complete the responsive unified trip workspace and surrounding redesign: Home, My Trips, Explore / Saved, Settings. Preserve existing URLs until replacements work; verify the feature inventory in `planning-workflow.md`, including manual editing, fixed stops, maps/routes, favorites, and proposal recovery. Consolidate saved-trip editing without duplicating trip state or guide pages.
  - Progress 2026-09-25: The planning workspace now keeps Guide central on desktop beside Plan or Map; on smaller screens Guide / Plan / Map are single views with shared trip, day, draft, and proposal state. The composer stays at the bottom of the bounded conversation, verified place choices remain in groups of up to three, detailed brief/day editing sits in Plan, and Map has a larger route canvas. Multi-day editing shows one day at a time. The supplied unified-workspace reference guides this slice. The surrounding Home, My Trips, Explore / Saved, Settings redesign, saved-trip consolidation, feature-inventory verification, and signed-in responsive browser review remain open.
  - Layout correction verified 2026-09-25: compact workspace header, viewport-sized conversation, collapsed secondary controls, and repaired punctuation. Fifteen focused planning tests and the client build passed; an isolated Edge fixture at 360/768/1440 px checked composer visibility, no page overflow, and draft preservation. Full signed-in provider-flow review remains open.
- [ ] **P12-T8** Implement owner-scoped active journey state: explicit Start Journey, selected day/current stop, manual arrival confirmation, Visited / Skip / Next stop, and refresh/resume behavior. Define validated API/schema contracts and migrations before persistence; verify ownership and itinerary-change handling. Do not claim arrival automatically.
- [ ] **P12-T9** Add an in-workspace place guide tied to the confirmed itinerary stop: resolve ambiguous place references, retrieve reliable attributable sources, show concise explanations and follow-up answers, and provide text-to-speech under P12-T1. Handle missing sources honestly; do not treat travel-inspiration photos as place evidence.
- [ ] **P12-T10** Adapt the remaining journey through reviewed proposals for tiredness, reported closures, or reduced time. Preserve visited/skipped progress and fixed commitments, calculate real routes, explain changes, and require confirmation before applying them.
- [ ] **P12-T11** Complete the two-mode conversational planner. **Choose with me** offers two or three compact verified place choices; **Plan for me** asks for missing required details, selects and schedules verified places across the trip, and accepts natural-language changes to the shared draft. Move automatic decisions behind bounded backend AI tools and validation, support fixed commitments and food/shopping preferences, and require exact review before saving. Verify provider failure recovery and a signed-in mobile/desktop journey.
  - Development support: the local server can exempt one configured, verified account from the 20-request daily AI quota. The exemption is restricted to `NODE_ENV=development` with a loopback client origin, keeps one active request per account, and does not change the hosted Supabase quota function. No migration is needed.
  - Conversational correction: Guide now displays ordinary question/answer bubbles, looks up the destination automatically, and only asks for a city choice when ambiguous. The long brief and place-management forms are collapsed; the plan shows a readable itinerary. Invalid calendar dates and conflicting trip lengths require clarification; an arrival plus duration proposes an inclusive date range for confirmation. Place selection and day scheduling use short verified references and one bounded output-repair attempt. Day-number/date references can target a drafted day for revision. Fixed commitments and conversational candidate replacement remain open; this does not complete P12-T11. Verification: 42 focused client/server tests and both production builds passed. The isolated browser conversation fixture passed at 360 and 1440 px through clarification, automatic lookup/planning, compact review, and explicit save. Provider responses were mocked in the browser; no live-provider success is claimed for this run. No migration was needed.
  - Invalid AI day schedules now recover with a provisional timetable for the already verified places when the requested time window can fit them and no fixed commitments are involved. The route and exact review still validate the result; Guide tells the user when provisional times were used. Focused scheduling tests and both production builds passed. A live-provider run of this recovery is still pending, so P12-T11 stays open.
  - Conversational replacement slice: in Revise day plan, a request using “replace” or “swap” can identify one drafted stop and a category through bounded AI output, discover verified nearby candidates through the allowlisted tool, select only a returned candidate, and rebuild that unsaved day. Fixed stops cannot be replaced through this action; the old preview remains if any step fails. Three focused service tests and both TypeScript builds passed. Multi-day target resolution, fixed-plan handling in automatic mode, and a signed-in live-provider journey remain open.
  - Progress: Guide now shows the two modes and groups place cards in a compact grid or mobile carousel. The automatic draft asks for destination, exact dates, and preferences; a new authenticated backend selection endpoint runs allowlisted Geoapify discovery, asks the model to choose only verified place IDs, validates day/date/pace/uniqueness limits, and passes those IDs to the existing validated AI day-preview endpoint. Shopping malls are a supported Geoapify category. The irrelevant single-day question is skipped for a whole-trip draft. Automatic planning currently accepts up to 14 days because each AI day preview consumes a separate daily quota slot. The exact proposal is prepared automatically, but the user must review and confirm it before a trip is created. Focused client/server tests and builds pass. Fixed commitments still require the guided path. Conversational candidate replacement, agent-controlled follow-up steps, and a signed-in browser journey remain open.
- [ ] **P12-T12** Reduce repeat place-photo API calls with shared caching across server restarts and instances. Review current Pexels storage and attribution terms first; cache the selected image URL and credit metadata with an expiry, keep the provider key on the server, and use browser/CDN caching for image delivery where permitted. Coalesce concurrent requests for the same place, include a short negative expiry, and measure API calls and cache hits before and after. The current 200-entry, 24-hour server memory cache and one-hour browser query cache remain in place until this is implemented; do not bulk-copy or store Pexels image files without confirming permission.
