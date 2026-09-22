# ADR 0001: Use npm Workspaces

- Status: Accepted
- Date: 2026-09-22

## Context

TravelMind contains a React client and an Express server that should remain independently runnable while sharing repository tooling and one dependency lockfile.

## Decision

Use an npm-workspaces monorepo with `client` and `server` workspaces. Install dependencies from the repository root and keep one root `package-lock.json`.

## Consequences

- Compatible dependencies may be hoisted to root `node_modules`.
- Each workspace still declares its own dependencies and scripts.
- Root commands can test and build both applications.
- Docker builds must use the repository root context and install from the lockfile rather than copying host dependencies.
