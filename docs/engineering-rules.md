# TravelMind Engineering Rules

## Scope and implementation

- Implement one logical task at a time.
- Inspect the current code before editing it.
- Preserve working behavior and the npm-workspaces structure.
- Do not implement future roadmap items automatically.
- Do not create placeholder behavior that appears complete.
- Clearly label mock data.
- Prefer direct, understandable solutions suitable for a diploma project.
- Place new code in the existing responsibility folders documented in `docs/architecture.md`; keep related tests beside it. Do not create empty placeholder directories.

## TypeScript and validation

- Use TypeScript throughout the client and server.
- Avoid `any` whenever reasonably possible.
- Keep domain types explicit and understandable.
- Validate request bodies, query parameters, relevant route parameters, external responses, and AI structured output with Zod.
- Do not assume third-party API responses are valid.

## Client

- For UI work, read `docs/ui-design.md` and the relevant screen mockup before editing. Reuse the shared visual language across pages, while respecting the current phase and accessibility requirements.
- Make each new or changed page usable on mobile, tablet, and desktop during its implementation; check narrow screens and avoid horizontal page overflow. Follow the responsive guidance in `docs/ui-design.md`.
- Keep components reasonably small and reusable.
- Prefer an existing shadcn/ui primitive for standard accessible controls. Add only components a current screen needs, keep them in `client/src/components/ui/`, and style them with the TravelMind tokens rather than accepting registry defaults as the product design.
- Keep business logic out of JSX.
- Represent loading, success, empty, and error states explicitly.
- Keep the interactive map central to the dashboard experience.
- Retain ordinary UI controls for actions that can also be performed through AI.

## Server and AI

The local development server may set `NODE_ENV=development` and `AI_DEV_UNLIMITED_EMAIL` in ignored `server/.env` for one verified test account. This bypasses only the AI daily reservation count on a loopback client origin; one active request per account is still enforced in the local server process. Production and other accounts continue using the Supabase reservation RPC. Provider billing still applies.

- Keep secrets and privileged operations on the server.
- Keep AI orchestration separate from UI components.
- Put Mapbox access behind reusable services.
- Validate AI tool calls and structured output before execution.
- Require confirmation for destructive or important AI-requested changes when appropriate.
- Reuse existing business services for AI actions.

## Tests and completion

- Use Jest for both workspaces.
- Use React Testing Library and jest-dom for client behavior.
- Use Supertest for API integration tests without opening a network port.
- Add or update focused tests whenever behavior changes.
- Run relevant tests during development, then run `npm test` and `npm run build` before declaring a task complete.
- The workspace Jest commands run serially by default. Parallel workers caused load-dependent UI test timeouts on the current development machine; use focused test paths during development and the root suite at milestone boundaries.
- For the local mobile/desktop browser and accessibility checks, follow [the browser runbook](../e2e/README.md). Browser tests use disposable local Supabase users and keep private provider keys on the server.
- After completing a task represented in `docs/phases.md`, change its checkbox to `[x]`.
- Mark a phase complete only when every required item in that phase is complete and verified.

## Git

Keep changes small and reviewable. After verification, commits should describe one logical increment. Commit and push only when the user has requested or authorized those actions. Never commit `.env`, credentials, API keys, `node_modules`, build output, coverage, or local caches.

## Architecture verification

Follow `docs/migrations.md` for database changes and `docs/place-data.md` before persisting provider-derived place data. Keep planned guarantees in `docs/architecture.md` distinct from implemented API/database documentation.

As their phases are implemented, add focused tests proving user isolation against real local RLS, atomic rollback, stale-revision rejection, duplicate AI confirmation handling, and safe provider failures. These tests should exercise outcomes rather than mirror implementation details.
