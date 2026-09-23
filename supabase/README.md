# Supabase database files

This directory contains the initialized local Supabase configuration and a private-profile migration. The migration replayed successfully on the local database on 2026-09-23. No schema has been applied to the hosted project; real cross-user RLS tests remain required.

Planned layout:

```text
supabase/
  config.toml       # created by Supabase CLI initialization
  migrations/       # versioned SQL: <timestamp>_<description>.sql
  seed.sql          # optional synthetic local fixtures
```

Create migration SQL with the CLI during Phase 3. Do not add placeholder SQL or commit generated CLI caches, database dumps, credentials, or real user data. The CLI-generated `.gitignore` excludes local state.

See [migration workflow](../docs/migrations.md) for local verification, deployment, and recovery. `docs/database.md` will document the implemented schema when it exists.
