# Database migrations

Status: planned workflow; Supabase CLI configuration, migrations, and a database are not implemented yet.

## Location and ownership

All database migrations live in **`supabase/migrations/` at the repository root**, not inside `server` or `docs`. Files use the CLI-generated `<timestamp>_<description>.sql` names. See [the directory guide](../supabase/README.md).

Migrations are the executable source of truth for tables, indexes, constraints, grants, RLS policies, and database functions. `docs/database.md` will describe the implemented schema once Phase 3 begins; the original brief is only a proposed schema.

## Workflow when Phase 3 begins

Install a pinned Supabase CLI development dependency from the monorepo root and initialize its configuration there. Local Supabase requires a compatible container runtime. Run commands from the repository root:

```sh
npx supabase init
npx supabase start
npx supabase migration new initial_schema
```

Edit the generated SQL, including grants and RLS in the same migration as new exposed tables. Use synthetic fixtures only. Once local setup is ready, rebuild the disposable local database and run the database integration tests:

```sh
npx supabase db reset --local
```

This resets local data. Never use a remote reset as a deployment procedure. Add a dedicated Jest database-test command during Phase 3 that uses local Supabase and real authenticated users; mocked API tests do not prove RLS enforcement.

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
