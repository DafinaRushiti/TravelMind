# Implemented database schema

Status: all three migrations were replayed and RLS-tested locally, linted, and applied to hosted TravelMind on 2026-09-23. Remote history matches local with no pending migration. A real-account hosted profile UI smoke test remains recommended.

## Profiles

Migration: `supabase/migrations/20260923123957_profiles.sql`.

`public.profiles` has one row per user. Its `id` is the primary key and references `auth.users(id)` with cascading deletion. `full_name` is a text field limited to 120 characters, `avatar_url` is optional, and `created_at` / `updated_at` are timestamp-with-time-zone fields. The application will create a profile after authentication; there is no signup trigger.

RLS is enabled. Only the `authenticated` role receives `SELECT`, `INSERT`, and `UPDATE` grants; `anon` receives none, and clients cannot delete profiles directly. Separate policies require `auth.uid() = id` for reading, creating, and updating a row. `server/src/db-tests/profiles.test.ts` signs up two local Auth users and verifies own-row reads/creation, cross-user isolation, anonymous rejection, and denied deletion directly through the Data API. It also verifies concurrent, real-token Express profile requests remain isolated. P3-T3 remains open until all initial tables have equivalent coverage.

## Trips, days, and itinerary items

Migration: `supabase/migrations/20260923160253_trip_planning_core.sql`.

`trips` belongs to `auth.users` through `user_id` (`ON DELETE CASCADE`). It stores user-entered title/destination, destination timezone, inclusive local start/end `date`, lifecycle status, a nonnegative revision, and audit timestamps. End date cannot precede start date; title and destination lengths are bounded; timezone must be recognized by PostgreSQL's timezone-name catalog. The revision starts at zero and will be advanced by atomic Phase 4 mutation functions, not client-supplied updates.

`trip_days` belongs to a trip (`ON DELETE CASCADE`), with positive `day_number` and unique `(trip_id, date)` and `(trip_id, day_number)`. `trip_items` belongs to a day (`ON DELETE CASCADE`) with user-entered title, unique nonnegative position per day, optional local `time` start, optional positive duration, and bounded notes. Provider-derived place fields are deliberately absent until their Phase 5 integration. Phase 4 mutation functions must also enforce cross-table date-range rules and revision updates; direct writes are closed meanwhile.

Only `authenticated` receives `SELECT` grants on these three tables. RLS permits the owner to read trips and descendants; anonymous and other users cannot read them. No direct `INSERT`, `UPDATE`, or `DELETE` grant is given to ordinary users; future mutations must use narrowly authorized functions. `service_role` has explicit fixture/admin grants but is not used for ordinary requests. Local direct Data API tests cover grants, ownership isolation, date order, uniqueness, and duration constraints.

### Time semantics

The single-destination trip's `destination_timezone` is a timezone name (for example `Europe/Madrid`), never a numeric UTC offset or an LLM guess. Trip/day `date` values and item `start_time` values are destination-local calendar/wall times. Audit timestamps are `timestamptz` instants. The browser must display itinerary times in the trip timezone, not silently reinterpret them in the viewer's local zone.

No Phase 3 code converts itinerary wall time into an instant. Before a later feature does so, it must reject nonexistent daylight-saving times and require explicit choice of earlier/later occurrence for ambiguous times; it must test both cases. Mapbox route durations remain separate provider results, not inferred from wall-time arithmetic.

## Favorites

Migration: `supabase/migrations/20260923161356_favorites.sql`.

`favorites` belongs to `auth.users` (`ON DELETE CASCADE`) and stores only Geoapify place ID, name, coordinates, primary category, compact address, fixed Geoapify/OpenStreetMap provenance, and retrieval time. The `(user_id, provider, external_place_id)` pair is unique; coordinates and text lengths are constrained. Do not save raw provider payloads. Geoapify and OpenStreetMap attribution is required wherever this data is displayed, under [ADR 0004](decisions/0004-use-geoapify-for-saved-pois.md).

Authenticated users can read only their own favorites through RLS. Direct writes are closed until a Phase 5 backend service validates provider responses and authorized persistence. Local direct Data API tests cover isolation, grants, uniqueness, and coordinate bounds.

AI conversation/proposal tables are deferred until their features in Phases 7–9; none are represented as implemented here.
