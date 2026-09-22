# Supabase database files

This directory reserves the database configuration location. Supabase has not been initialized and no schema has been applied.

Planned layout:

```text
supabase/
  config.toml       # created by Supabase CLI initialization
  migrations/       # versioned SQL: <timestamp>_<description>.sql
  seed.sql          # optional synthetic local fixtures
```

Create migration SQL with the CLI during Phase 3. Do not add placeholder SQL or commit generated CLI caches, database dumps, credentials, or real user data. Add appropriate generated-file ignore rules when initializing the CLI.

See [migration workflow](../docs/migrations.md) for local verification, deployment, and recovery. `docs/database.md` will document the implemented schema when it exists.
