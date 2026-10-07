# Database migrations

On 2026-10-07, `20261007120000_increase_daily_ai_limit.sql` raised the per-user UTC daily AI reservation limit from 20 to 50, leaving the one-active-request rule unchanged. The linked hosted development dry run listed only this migration, and `supabase db push` applied it. Local database integration verification was unavailable because Docker was not running; the root Jest suites and builds passed.

Status: the first nine migrations through `20260923170005` were applied to hosted TravelMind on 2026-09-23. `20260924120000_ai_usage.sql` and `20260924130000_ai_itinerary_proposals.sql` were applied locally, tested with synthetic local Auth users, linted without schema errors, and applied to the linked hosted project on 2026-09-24. `20260924150000_create_trip_with_days.sql` was applied locally without resetting data, passed real-token local trip/day integration tests, and was applied to the linked hosted TravelMind project on 2026-09-24; a follow-up hosted dry run showed no pending migrations. Proposal tests cover RLS, direct-write denial, stale/expired proposals, idempotent confirmation, and atomic rollback. Hosted AI proposal UI smoke testing remains outstanding. Read-only hosted Data API checks previously returned `401` for anonymous access to trips, days, items, and favorites.

`20260924170000_ai_new_trip_proposals.sql` and its follow-up foreign-key correction `20260924170100_ai_new_trip_proposal_trip_delete.sql` were applied to local Supabase and then the linked hosted TravelMind project on 2026-09-24. Local real-token tests passed for owner isolation, invalid-operation rejection, atomic trip/day/stop creation, repeat-safe confirmation, expiry rejection, and rollback after a failed stop insert. A hosted dry run after rollout showed no pending migrations. Signed-in hosted API and React confirmation UI integration checks passed on 2026-09-24; disposable trips were deleted.

`20260924190000_ai_multi_day_trip_proposals.sql` extends those snapshots for editable stops across several days. It was applied to local Supabase, passed schema lint and focused real-token tests for atomic multi-day creation, owner denial, duplicate rejection, retry safety, and rollback. It was applied to linked hosted TravelMind on 2026-09-24. A follow-up hosted dry run reported no pending migrations, and the local and remote migration histories match. Signed-in hosted API and React confirmation UI integration checks passed with two-day plans on 2026-09-24; a full browser journey remains P10-T5.

`20260925100000_fixed_trip_commitments.sql` adds a fixed-stop flag to `trip_items`, a fixed-commitment JSONB column to the existing `ai_new_trip_proposals` table, and owner-scoped RPCs for fixed multi-day confirmation and marking an existing item. It was applied locally and to linked hosted TravelMind on 2026-09-25. Focused real-token local proposal tests passed; a hosted `supabase db push --dry-run` reported no pending migrations afterward. The multi-day migration above remains present and applied; Supabase Table Editor shows `multi_day_operations` as a column on `ai_new_trip_proposals`, not as a separate table.

`20260924200000_ai_day_revision_proposals.sql` adds owner-scoped, expiring saved-day revision proposals and atomic, repeat-safe create/apply RPCs. It was applied to local Supabase on 2026-09-24; a focused real-token test passed for ownership, invalid IDs, denied direct writes, exact reorder/removal, stale and expired proposals, and retry safety. It was applied to the linked hosted TravelMind project on 2026-09-25. A follow-up hosted dry run reported no pending migrations.

`20260926123000_five_stop_day_revisions.sql` raises the saved-day revision proposal limit to five mapped stops. It passed a local real-token create/apply test, then was applied to the linked hosted development project on 2026-09-26. The hosted dry run afterward reported no pending migrations.

## Connection string and local secrets

The hosted development project reference is `wrwnrvmvimmtpcryfrqt`. This is an identifier, not a credential. The local CLI is linked to this project; inspect the target and migration list before future remote pushes.

The PostgreSQL connection string belongs in the ignored repository-root `.env` as `SUPABASE_DB_URL`. Replace `[YOUR-PASSWORD]` yourself, and percent-encode reserved password characters. Keep this URL out of `client/.env`, browser code, Git, and chat messages. The root `.env` is a storage location for future database-tooling commands; the Supabase CLI does not automatically read it for local commands. Express will use a user-scoped Supabase client rather than a direct privileged PostgreSQL connection for normal requests.

The direct `db.<project-ref>.supabase.co:5432` endpoint requires IPv6 unless the project has Supabase's IPv4 add-on. If your network is IPv4-only, copy the **session pooler** URL from the Supabase Dashboard's Connect dialog instead; its host and username differ. Do not invent the pooler hostname. Local migration replay uses Docker and does not require the hosted database password. No command in this document connects to the hosted project unless explicitly stated.

The app workspaces have their own ignored `client/.env` and `server/.env`, each mirrored by a tracked `.env.example`. Fill their publishable-key fields from the Supabase project's API settings before implementing hosted authentication. A publishable key may be used by the browser; a database password, secret key, or service-role key must never go in a `VITE_` variable. Do not assume the repository-root `.env` is loaded by either app workspace.

## Location and ownership

All database migrations live in **`supabase/migrations/` at the repository root**, not inside `server` or `docs`. Files use the CLI-generated `<timestamp>_<description>.sql` names. See [the directory guide](../supabase/README.md).

Migrations are the executable source of truth for tables, indexes, constraints, grants, RLS policies, and database functions. `docs/database.md` will describe the implemented schema once Phase 3 begins; the original brief is only a proposed schema.

## Workflow when Phase 3 begins

The pinned Supabase CLI is installed at the monorepo root and `supabase/config.toml` is initialized there. Local Supabase requires a running Docker-compatible container runtime. Run commands from the repository root:

```sh
npx supabase start
npx supabase migration new <change_name>
```

Edit the generated SQL, including grants and RLS in the same migration as new exposed tables. Use synthetic fixtures only. The first migration is `profiles.sql`; trip and place tables are deliberately deferred until ownership, timezone, and place-provider storage boundaries are settled. Once local setup is ready, rebuild the disposable local database and run the database integration tests:

```sh
npx supabase db reset --local
```

This resets local data. Never use a remote reset as a deployment procedure. The profile RLS suite uses Jest and makes direct Data API requests with two synthetic local Auth users. On Windows PowerShell, run it without printing or storing the local anon key:

```powershell
$localStatus = npx supabase status --output json | ConvertFrom-Json
$env:LOCAL_SUPABASE_URL = $localStatus.API_URL
$env:LOCAL_SUPABASE_ANON_KEY = $localStatus.ANON_KEY
$env:LOCAL_SUPABASE_SERVICE_ROLE_KEY = $localStatus.SERVICE_ROLE_KEY
npm run test:db -w server
Remove-Item Env:LOCAL_SUPABASE_URL, Env:LOCAL_SUPABASE_ANON_KEY, Env:LOCAL_SUPABASE_SERVICE_ROLE_KEY
```

The local service-role credential is used only for synthetic fixture inserts; do not print it or use the hosted service-role key. The test command refuses a non-loopback URL, so it cannot accidentally create test users in the hosted project. Ordinary `npm test` stays independent of Docker; add equivalent direct tests for every new table.

Commit migrations with the related application change. After a migration has been shared/applied, add a new corrective migration instead of rewriting history. Capture any experimental Studio changes in reviewed SQL and prove they reproduce from a clean local reset.

## Deployment and recovery

Link the CLI to the intended project during deployment setup. Verify the project reference and pending migration list before applying anything remotely:

```sh
npx supabase migration list
npx supabase db push --dry-run
npx supabase db push
```

These are future deployment instructions, not commands to execute during documentation work. Keep credentials outside Git. Apply migrations once through the deployment workflow, never on each Express instance startup.

Prefer additive schema changes compatible with both the old and new API. Deploy the compatible migration before the API; remove old columns only in a later release. An application rollback does not undo SQL or recover deleted data. Before destructive changes, verify the available backup/export and restore procedure on a disposable database. Do not assume a paid backup or point-in-time recovery plan exists.

Reference: [Supabase migration workflow](https://supabase.com/docs/guides/deployment/database-migrations) and [CLI reference](https://supabase.com/docs/reference/cli/introduction), checked 2026-09-22.


## Saved-plan hosted rollout (2026-09-28)
20260927220000_saved_plan_proposals.sql was the only pending linked-project migration. The dry run listed only that file; the push succeeded, and a second dry run reported the remote database up to date with no pending migrations. It adds an owner-scoped proposal table and create/apply RPCs without rewriting existing trip rows. Signed-in hosted application smoke verification remains open.

## Active saved-plan rollout (2026-09-28)

20260928140000_active_saved_plan_additions.sql was the only pending linked-development migration. It replaces validation only, with no row changes or table/permission changes. Local real-token tests failed before it and passed after application: active journey progress, immutable existing visits, atomic two-day apply, owner denial, stale-snapshot rejection and repeat safety. The hosted push succeeded; the final dry run reports no pending migrations. This is database rollout evidence, not a hosted application deployment.


`20260929100000_manual_schedule_edits.sql` is additive: two owner-scoped functions for atomic manual time edits; no table/data removal or policy changes. Hosted dry-run showed only this migration pending; it was applied to linked development Supabase on 2026-09-29. A real-user synthetic mapped-trip check passed atomic save, stale revision denial and fixed-conflict rollback, with fixture cleanup afterward.

## Reviewed trip day rollout (P14-T6, 2026-09-29)

Local supabase db push applied both 20260929100000_manual_schedule_edits.sql (previously pending locally) and 20260929160000_trip_day_extension.sql. The latter adds an authenticated atomic RPC; no tables or existing data are removed. Its disposable regression passed:

```powershell
Get-Content -Raw server/src/db-tests/trip-day-extension.sql | docker exec -i supabase_db_travelmind psql -U postgres -d postgres -v ON_ERROR_STOP=1
```

Fixtures run in a rolled-back transaction. With explicit user authorization, `20260929160000_trip_day_extension.sql` was applied to linked hosted development project `wrwnrvmvimmtpcryfrqt` on 2026-09-29. The preflight dry run listed only this migration; the push succeeded. The subsequent dry run reported `upToDate: true` with no pending migrations, and all 33 local/remote migration versions match. This confirms database rollout; hosted signed-in application checks, backups and application deployment remain P14-T13.

## Database maintenance rollout (2026-09-30)

`20260930010000_database_maintenance.sql` restricts the hosted RLS event-trigger handler grant if present, improves the journey SELECT policy, adds eight foreign-key indexes, and schedules seven-day-grace cleanup of expired pending AI proposals. Local `migration up` and lint passed; the job, policy, and indexes were verified. Hosted `db push --dry-run` listed only this migration before push. The push succeeded; a second dry run found no pending migrations. Hosted advisors no longer report the function grant, missing foreign-key indexes, or the journey-policy warning. Supabase Auth leaked-password protection is an Auth setting available only on Pro or higher, not a database migration.
