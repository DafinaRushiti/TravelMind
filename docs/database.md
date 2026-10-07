# Implemented database schema

Status: migrations through `20260927170000_journey_fixed_stop_position.sql` are applied to linked hosted development TravelMind. A hosted dry run on 2026-09-27 reported no pending migrations. New-trip proposal creation/application passed local real-token tests and signed-in hosted API and React confirmation UI integration checks. The journey migrations passed local schema lint, real-token tests, and a signed-in local browser journey; a signed-in hosted application smoke check remains a release task.

## Active journey

`20260926120000_trip_journeys.sql` adds one `trip_journeys` row per owned trip day. It stores the current item, per-item progress, the trip revision used for the itinerary, and its own optimistic revision. Owner-only SELECT uses RLS; direct table writes are denied. The authenticated `advance_trip_journey` security-definer RPC derives ownership from `auth.uid()`, locks the trip and progress row, validates transitions, and returns the updated row. `20260926121000_journey_arrival_selection.sql` permits explicit arrival at another unfinished item on the selected day. `20260926122000_single_arrived_journey_stop.sql` clears a previous `arrived` marker when changing the current stop. It preserves visited/skipped entries. All three migrations applied locally and to linked hosted TravelMind. Local schema lint, the real-token owner/action/reconciliation test, and signed-in mobile/desktop browser journeys passed on 2026-09-26. Hosted migration history lists all three versions and a follow-up dry run reports no pending migrations.

## Profiles

Migration: `supabase/migrations/20260923123957_profiles.sql`.

`public.profiles` has one row per user. Its `id` is the primary key and references `auth.users(id)` with cascading deletion. `full_name` is a text field limited to 120 characters, `avatar_url` is optional, and `created_at` / `updated_at` are timestamp-with-time-zone fields. The application will create a profile after authentication; there is no signup trigger.

RLS is enabled. Only the `authenticated` role receives `SELECT`, `INSERT`, and `UPDATE` grants; `anon` receives none, and clients cannot delete profiles directly. Separate policies require `auth.uid() = id` for reading, creating, and updating a row. `server/src/db-tests/profiles.test.ts` signs up two local Auth users and verifies own-row reads/creation, cross-user isolation, anonymous rejection, and denied deletion directly through the Data API. It also verifies concurrent, real-token Express profile requests remain isolated. P3-T3 remains open until all initial tables have equivalent coverage.

## Trips, days, and itinerary items

Migration: `supabase/migrations/20260923160253_trip_planning_core.sql`.

`trips` belongs to `auth.users` through `user_id` (`ON DELETE CASCADE`). It stores user-entered title/destination, destination timezone, inclusive local start/end `date`, lifecycle status, a nonnegative revision, and audit timestamps. End date cannot precede start date; title and destination lengths are bounded; timezone must be recognized by PostgreSQL's timezone-name catalog. The revision starts at zero and will be advanced by atomic Phase 4 mutation functions, not client-supplied updates.

`trip_days` belongs to a trip (`ON DELETE CASCADE`), with positive `day_number` and unique `(trip_id, date)` and `(trip_id, day_number)`. `trip_items` belongs to a day (`ON DELETE CASCADE`) with user-entered title, unique nonnegative position per day, optional local `time` start, optional positive duration, and bounded notes. Provider-derived place fields are deliberately absent until their Phase 5 integration. Phase 4 day/item mutations enforce cross-table date-range rules and revision updates; direct table writes remain closed.

Only `authenticated` receives `SELECT` grants on these three tables. RLS permits the owner to read trips and descendants; anonymous and other users cannot read them. No direct `INSERT`, `UPDATE`, or `DELETE` grant is given to ordinary users; future mutations must use narrowly authorized functions. `service_role` has explicit fixture/admin grants but is not used for ordinary requests. Local direct Data API tests cover grants, ownership isolation, date order, uniqueness, and duration constraints.

### Time semantics

The single-destination trip's `destination_timezone` is a timezone name (for example `Europe/Madrid`), never a numeric UTC offset or an LLM guess. Trip/day `date` values and item `start_time` values are destination-local calendar/wall times. Audit timestamps are `timestamptz` instants. The browser must display itinerary times in the trip timezone, not silently reinterpret them in the viewer's local zone.

No Phase 3 code converts itinerary wall time into an instant. Before a later feature does so, it must reject nonexistent daylight-saving times and require explicit choice of earlier/later occurrence for ambiguous times; it must test both cases. Mapbox route durations remain separate provider results, not inferred from wall-time arithmetic.

## Favorites

Migration: `supabase/migrations/20260923161356_favorites.sql`.

`favorites` belongs to `auth.users` (`ON DELETE CASCADE`) and stores only Geoapify place ID, name, coordinates, primary category, compact address, fixed Geoapify/OpenStreetMap provenance, and retrieval time. The `(user_id, provider, external_place_id)` pair is unique; coordinates and text lengths are constrained. Do not save raw provider payloads. Geoapify and OpenStreetMap attribution is required wherever this data is displayed, under [ADR 0004](decisions/0004-use-geoapify-for-saved-pois.md).

Authenticated users can read only their own favorites through RLS. Direct table writes are closed; the Phase 5 Express service validates Geoapify details before calling the owner-scoped mutation function. Local direct Data API tests cover isolation, grants, uniqueness, and coordinate bounds.

Migration `supabase/migrations/20260923170004_favorite_mutations.sql` adds authenticated owner-scoped save and delete RPCs. Save derives `user_id` from `auth.uid()`, fixes provider/source provenance, records retrieval time in the database, and upserts on `(user_id, provider, external_place_id)`. Delete requires the same owner. Ordinary direct table writes remain denied. An authenticated caller can invoke the RPC directly for their own row, so only the Express API path guarantees a fresh, validated Geoapify details lookup; never treat arbitrary directly written favorite metadata as independently verified provider output. Real-token integration tests cover own-row CRUD, cross-user isolation, and denied direct table writes.

Basic AI chat history stays in the current browser tab. The Phase 8 proposal table below stores only exact pending itinerary operations and their application state, not conversations.

## AI usage reservations

Migration: `supabase/migrations/20260924120000_ai_usage.sql` (replayed and tested locally, linted, and applied to hosted TravelMind on 2026-09-24).

`ai_usage_reservations` stores the caller's user ID, UTC usage day, reservation status (`reserved`, `completed`, or `failed`), creation/expiry time, and optional completion time. It contains no prompt or model response. RLS permits authenticated users to read only their own rows; direct writes are closed. A pair of narrow public RPC wrappers calls private functions that derive the owner from `auth.uid()`. Reservation takes a transaction-scoped advisory lock for that user, then atomically enforces at most 50 attempted requests per UTC day and one unexpired active request. The increase from 20 to 50 is in `20261007120000_increase_daily_ai_limit.sql`, applied to hosted development on 2026-10-07. Failed/abandoned requests still consume a daily slot; an abandoned active request expires after 45 seconds. Completion can only update a reservation owned by the caller. Direct local Data API tests cover two simultaneous calls, daily quota, cross-user isolation, and denied direct writes.

## AI itinerary proposals

Migration: `supabase/migrations/20260924130000_ai_itinerary_proposals.sql` (verified locally, linted, and applied to linked hosted TravelMind on 2026-09-24).

`ai_itinerary_proposals` stores the owner, target trip, base revision, 1–8 JSON operations referencing owned trip days and saved favorites, pending/applied status, creation/expiry, and recorded applied revision. Pending proposals expire after ten minutes. RLS allows an authenticated owner to read only their proposals; direct writes are denied. Authenticated RPCs validate ownership and operations, and the apply RPC locks the proposal and trip, checks expiry/revision, inserts place snapshots, increments revision, and records completion in one transaction. A repeated apply returns the recorded result. A failed later operation rolls back earlier inserts. Local direct Data API and Express tests cover cross-user denial, invalid IDs, denied writes, stale/expired proposals, repeat apply, and rollback. No live OpenRouter call is part of the database suite.

## Saved-day AI revision proposals

Migration `20260924200000_ai_day_revision_proposals.sql` adds `ai_day_revision_proposals` with an owner, trip/day, base revision, one to four ordered JSON operations, ten-minute expiry, pending/applied state, and recorded applied revision. Each operation references an existing item on the selected owned day and contains a suggested start time and duration. The authenticated `create_ai_day_revision_proposal` RPC checks ownership, revision, IDs, duplicates, and nonoverlapping time bounds. The `apply_ai_day_revision_proposal` RPC locks the proposal and trip, removes omitted day stops, reorders and reschedules retained stops, increments revision once, and records the result atomically. Repeated application returns the recorded result. Owner-only SELECT is granted; direct writes are denied. Express validates model output and Mapbox walking limits before creation. Local real-token testing covers cross-user denial, invalid IDs, direct-write denial, exact apply, removal, stale/expired proposals, and retries.

## Trip CRUD functions

Migration: `supabase/migrations/20260923170000_trip_crud.sql` (local verification complete; applied to hosted TravelMind).

`public.create_trip`, `public.update_trip`, and `public.delete_trip` are authenticated, security-invoker RPC wrappers. Their narrowly scoped implementations live in non-exposed `private` schema, run as security-definer with an empty search path, derive the caller from `auth.uid()`, and explicitly check ownership. Ordinary users still have no direct table write grants. Updates and deletes lock the owned trip row and compare `expected_revision`; updates increment it in the same transaction. Date changes cannot exclude an already planned day. Deletes cascade through days and items. The functions expose no user-ID argument, so a caller cannot assign another owner.

Local integration tests use real Supabase Auth tokens through Express to verify CRUD, cross-user isolation, direct Data API write rejection, and stale-revision conflicts.

Migration `supabase/migrations/20260924150000_create_trip_with_days.sql` adds an owner-scoped `create_trip_with_days` RPC for the verified manual creation path. It calls the existing private trip creator and inserts each inclusive date as a day in one transaction; an invalid timezone, range, or insert rolls back the whole call. The function accepts at most 366 days and returns the new draft trip at revision zero. Its public wrapper is executable by authenticated callers, but only Express re-verifies Mapbox destination and Geoapify timezone data; a direct RPC call still cannot assign another owner. Local real-token tests cover leap-day generation, failed-create rollback, and cross-user read denial. The older `create_trip` RPC remains for compatibility and does not auto-create days.

## Itinerary CRUD functions

Migration: `supabase/migrations/20260923170001_itinerary_crud.sql` (applied to hosted TravelMind).

Authenticated RPC wrappers create, update, and delete trip days and items. The implementations live in the non-exposed `private` schema, derive the user through `auth.uid()`, lock the owned parent trip, compare its revision, and increment it in the same transaction. Days must fall within the parent trip's date range; a day number is calculated from the trip start date. New items append after the current maximum position. Deleting a day cascades to its items. All results are constrained by the existing table checks, unique indexes, and RLS/read grants. Direct table writes are still denied.

## Atomic item moving and reordering

Migration: `supabase/migrations/20260923170002_move_trip_item.sql` (applied to hosted TravelMind).

The authenticated `public.move_trip_item` wrapper invokes a private, owner-checked transaction. It locks the parent trip and checks its revision, verifies that the target day belongs to that trip, temporarily shifts positions above the existing range, and then assigns dense zero-based positions in the source and target days. This avoids intermediate collisions with the immediate `(trip_day_id, position)` uniqueness constraint. An invalid target position or stale revision rolls back the entire operation. Local real-token tests cover cross-user denial, same-day reorder, cross-day move, compacted positions, invalid-position rollback, and stale revision.

Migration `supabase/migrations/20260923170003_recompute_day_numbers.sql` updates the private trip-edit function so changing a trip's start date recomputes existing day numbers atomically. It also uses temporary numbers to avoid uniqueness collisions. A rejected date range leaves both the trip and days unchanged; local integration tests cover both outcomes.

## Provider-backed itinerary stops

Migration `supabase/migrations/20260923170005_itinerary_places.sql` adds nullable, narrow Geoapify place snapshot fields to `trip_items`: provider/source, place ID, coordinates, category, address, and retrieval timestamp. A completeness check requires these fields to be consistently absent for manual items or present for Geoapify-backed items. The snapshot remains after a favorite is removed; favorites and trip stops have independent lifecycles. The authenticated `add_place_trip_item` RPC locks the owned trip, checks its expected revision, appends one item, and stores the snapshot in one transaction. Express first verifies Geoapify details; a directly called RPC still enforces ownership but cannot independently prove provider authenticity. Local real-token tests cover place insertion, stale/cross-user denial, and preservation after unsaving.
## New-trip AI proposals

`public.ai_new_trip_proposals` stores an owner-scoped, ten-minute snapshot for confirming a new AI-guided trip. It records verified destination fields, the inclusive date range, one planned day, one to four accepted Geoapify place snapshots with suggested times, and pending/applied state. Authenticated users have SELECT under owner RLS, but no direct table write grants. The public invoker RPCs `create_ai_new_trip_proposal` and `apply_ai_new_trip_proposal` call private owner-checked functions. Applying a pending proposal creates the trip, every date as a day, and its accepted stops in one transaction; an applied proposal records the resulting trip ID and returns it on repeated confirmation. Deleting the trip cascades to its proposal. Provider verification happens in Express before proposal creation; the database validates shape, bounds, ordering, ownership, expiry, and atomic application but cannot independently contact Geoapify.

Migration `20260924190000_ai_multi_day_trip_proposals.sql` adds nullable `multi_day_operations` to the same table. A new owner-scoped `create_ai_multi_day_trip_proposal` RPC stores one to twenty distinct place snapshots across verified trip dates, at most four per day. The private validator checks each day independently for time ordering and overlap and rejects repeated place IDs across the trip. The existing apply RPC now handles either proposal shape, inserting all accepted stops into their matching trip days in one transaction; rollback and repeat-safe confirmation remain intact. The old one-day RPC and existing rows continue to work. The migration was applied and linted locally, passed real-token multi-day ownership, rollback, and idempotence tests, and was applied to linked hosted TravelMind on 2026-09-24.

Migration `20260927124000_five_stop_new_trip_days.sql` raises the new-trip proposal snapshot and per-day validator limit to five stops while retaining the twenty-stop total, place uniqueness, time ordering, owner checks, and exact confirmation. Local real-token tests applied a five-stop day and rejected a sixth. The migration was applied to the linked hosted development project on 2026-09-27.

Migration `20260925100000_fixed_trip_commitments.sql` adds `trip_items.is_fixed` (default false) and `ai_new_trip_proposals.fixed_commitments` (default empty array). It does not create a separate multi-day table. The new owner-scoped multi-day proposal RPC checks that every reported fixed date, place, time, and duration exactly matches a proposed stop. The apply RPC persists those matching stops with `is_fixed = true`; older proposals and flexible stops continue to work. `set_trip_item_fixed` changes the flag on an owned stop under the trip revision lock. Direct table writes remain closed to ordinary users. Local real-token proposal tests passed, the migration was applied to linked hosted TravelMind on 2026-09-25, and a subsequent hosted dry run found no pending migrations.
# Five-stop saved-day revision migration

`20260926123000_five_stop_day_revisions.sql` raises the owner-scoped saved-day revision proposal limit from four to five operations and updates its apply function to accept the fifth mapped stop. It passed local migration and real-token database tests. It was applied to linked hosted Supabase on 2026-09-26; a subsequent dry run reported no pending migrations.

## Shared Pexels photo metadata cache

Migration `20260927120000_pexels_photo_cache.sql` adds `public.pexels_photo_cache`, keyed by normalized place or destination search key. It stores only the selected image URL, alt text, photographer/source attribution and expiry, or a negative result; it does not copy image files or store the Pexels API key. Positive entries expire after 24 hours and negative entries after one hour. RLS is enabled and ordinary authenticated/anonymous access is revoked; only the server-only Supabase service role can read or write it. The API retains a bounded in-memory fallback when the shared cache is not configured or unavailable. This migration is applied to hosted development; the server-only key has not been configured for shared-cache use.

## Optional trip origins and journey adaptation

`20260927121000_trip_origins.sql` adds one optional `trip_origins` row per owned trip, storing the reviewed Geoapify place ID, name, address, coordinates, kind (`stay` or `start`), and provider attribution. Owner RLS permits reads; ordinary direct writes are denied. Authenticated set/clear RPCs check trip ownership and the expected trip revision in a transaction. Express re-verifies a Geoapify search choice before calling set. No origin is created automatically.

`20260927122000_journey_adaptation_guard.sql` adds a nullable journey revision and locked-stop snapshot to `ai_day_revision_proposals`. A journey-only creation RPC snapshots visited/skipped and fixed stops. The apply trigger rejects a changed journey revision or a changed locked stop after the proposal operations run, rolling back the whole apply transaction. `20260927123000_fix_journey_adaptation_match.sql` corrects JSONB comparison of locked stops during creation. A local real-token test covers ownership, rejection of removing a visited stop, stale progress, and a successful remaining-stop removal. Both migrations are applied to hosted development.


## Flexible planner migration

`20260927140000_flexible_planner_stop_counts.sql` removes the five-stop operation and twenty-stop multi-day constraints and corresponding private validator count checks. Nonempty arrays, exact operation shapes, unique IDs, valid day ranges and nonoverlapping visit times remain mandatory. Saved-day revision creation now accepts all mapped stops instead of at most five. Existing RLS, ownership, expiry, atomic confirmation, revision and journey-lock checks are preserved. Applied locally and to hosted development on 2026-09-27; a real-token local test confirms 24 stops over three days and existing journey guards.

## New-trip origin snapshots and explicit return choice

Migration `20260927160000_new_trip_origins.sql` adds nullable validated JSON `ai_new_trip_proposals.origin` and `trip_origins.return_to_origin boolean not null default false`. Origin snapshots require typed query/name/address/provider ID, finite in-range latitude/longitude, stay/start kind, Geoapify provider and a boolean return choice. They are checked both at creation and application. Ordinary table writes remain closed and existing ownership RLS is retained.

`create_ai_multi_day_trip_proposal_with_origin` wraps the existing owned, validated multi-day/fixed-commitment creator and stores the origin in the same transaction. `apply_ai_new_trip_proposal` inserts the reviewed origin inside its existing atomic trip/day/item save, with revision 1. Applied proposals return their original result on retry without changing an origin edited afterward. `set_trip_origin_with_return` wraps the existing owner/revision-checked saved-trip origin mutation and records the separate return flag atomically. The original set/clear RPC signatures remain compatible. Private functions have fixed search paths; anonymous execution is revoked. The validation function also permits service-role maintenance of proposals.

Applied to local and hosted development on 2026-09-27. Real-token local tests verified atomic confirmation, cross-user read/apply denial, invalid typed fields, revision checks, origin removal and idempotent retry behavior.

### Fixed booking positions during journey adaptation

`20260927170000_journey_fixed_stop_position.sql` updates the atomic adaptation apply trigger. It still verifies the owned journey revision and the existence, time, duration and fixed flag of every locked stop. Completed (visited/skipped) stops also retain their old position; an unfinished fixed booking may shift its list index when an earlier flexible stop is removed. The transaction keeps its booking details unchanged. Local real-token tests cover rejection of fixed-time edits, gap closure before a booking, preservation of visited progress and idempotent application.

The fixed-position correction is applied locally and to linked hosted development on 2026-09-27. Application deployment remains a separate release check.

### Saved-trip mixed-day proposals

`20260927220000_saved_plan_proposals.sql` creates owner-only `ai_saved_plan_proposals` with no direct client writes. Owner-checked functions create a 20-minute review and apply all included days atomically with one trip revision increment. Validation checks day membership, existing item identity, unchanged timed visits, verified snapshot shape, nonoverlapping times, and absence of active journeys. Repeat apply is idempotent. A local real-token Supabase test passed for two-day saving, an existing untimed stop, and cross-user denial. Applied locally; automatic approval review rejected applying this persistent migration to linked hosted development without explicit user deployment authorization.


Hosted rollout update (2026-09-28): 20260927220000_saved_plan_proposals.sql applied to linked development Supabase; follow-up dry run shows no pending migrations. Signed-in hosted application smoke verification remains open.

### Active saved-plan validation - 2026-09-28

Migration 20260928140000_active_saved_plan_additions.sql replaces private.validate_saved_plan without changing tables, RLS, grants or existing rows. Existing owned-trip locks shared with journey actions protect snapshot validation during create/apply. Started days require the reviewed journey revision, current_item_id and progress to match current state, and full_schedule must begin with every existing item ID in existing position order. Existing scheduled times/durations remain immutable. New visits follow the retained journey. Missing/stale snapshots, reordered/dropped visits and foreign-owner applies are rejected; inactive days still accept null/no journey snapshot. Applying the proposal uses the existing atomic function, retains journey state and marks its itinerary as changed for explicit resume. Local real-token tests pass, including multi-day rollback on stale progress and idempotent apply. Applied locally and to linked development; final remote dry run has no pending migrations.


### Manual schedule edit RPC

Migration `20260929100000_manual_schedule_edits.sql` adds public/private `update_trip_item_schedule`. The function locks the owned trip with its expected revision, checks journey revision under lock, verifies all schedule IDs belong to that day, protects fixed and visited/skipped times and durations, saves the activity and affected start times in one transaction, and advances the trip revision once. Stop positions and journey progress are unchanged. Execution is restricted to authenticated users; existing RLS and direct-table write restrictions remain. Applied to linked development Supabase on 2026-09-29.

### Atomic reviewed day creation (P14-T6)

20260929160000_trip_day_extension.sql adds private/public add_reviewed_trip_day(uuid,bigint,date,boolean). The public wrapper is security invoker; the private function uses a fixed empty search_path and the existing owner/revision trip lock. Execute is restricted to authenticated users; anonymous/public execution and direct table writes remain closed. No new tables or RLS policies. In one transaction, validate the date, optionally extend end_date, then use existing create_trip_day to add an empty date and increment revision. Any failure rolls back the extension. Existing trip_items and trip_journeys remain unchanged, including fixed bookings and visited progress. Journey itinerary-revision safeguards remain active after the trip revision changes.

Applied to local Supabase and, with explicit user authorization, linked hosted development Supabase on 2026-09-29. Hosted push succeeded; the follow-up dry run found no pending migrations and local/remote migration histories match. Disposable local SQL verification covers extension, an inside-range date, existing-day/booking/progress preservation, stale review, owner denial, rejected unconfirmed extension, and full rollback on duplicate creation. The test runs as local postgres with synthetic JWT identity, not a signed-in hosted client or a role-permission test. Hosted application verification remains P14-T13.

### Database maintenance (2026-09-30)

`20260930010000_database_maintenance.sql` restricts browser-role execution of Supabase's `rls_auto_enable()` event-trigger handler where present, improves the journey owner-read policy, and adds eight foreign-key indexes on AI proposals and journeys. Existing owner and cache indexes remain useful despite current unused-index notices.

It enables `pg_cron` and schedules `travelmind-expired-pending-proposals` daily at 03:17 UTC. Only pending AI itinerary, day revision, new-trip, and saved-plan proposals expired more than seven days ago are deleted; applied proposal records remain. The same narrow cleanup runs once during migration. Trips, days, items, and journey progress are unaffected. Local migration, scheduled job, policy, and indexes passed verification. The hosted push succeeded; follow-up dry run found no pending migration, the job is active, and the targeted advisor warnings cleared. At rollout, 30 new-trip and 6 saved-plan expired pending proposals were still within the seven-day grace period.
