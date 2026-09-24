# TravelMind - Codex Instructions

Before changing the project, read `docs/PROJECT.md`, inspect the codebase, and consult only the relevant linked documentation.

## Core rules

- Keep the architecture simple; implement only the requested scope.
- Put Express handlers in `server/src/routes`, cross-cutting request handling in `server/src/middleware`, and business/provider operations in `server/src/services`. Put routed React screens in `client/src/pages`, shared UI in `client/src/components`, and shared API calls in `client/src/services`. Keep related tests beside the code.
- Follow `docs/architecture.md` for import boundaries. Do not add empty scaffold folders or a second controller layer without a concrete need.
- Build every UI screen for mobile, tablet, and desktop; use `docs/ui-design.md` for responsive guidance.
- Preserve working behavior, use TypeScript, avoid `any`, and add focused Jest tests.
- Keep secrets and OpenRouter requests on the backend.
- AI requests controlled tools; the backend validates, authorizes, and executes them through shared business services.
- Mapbox supplies real places, routes, and distances; the LLM must not invent them.
- Validate external input and AI structured output with Zod.
- Enable and respect Supabase Row Level Security.
- Ask before major architectural changes.
- After verifying a task, mark its stable ID complete in `docs/phases.md`; mark the phase complete only when every required task is done.
- Create or update `docs/api.md` and `docs/database.md` when their corresponding implemented systems change.

## Documentation routing

- Product journey for trips, AI, and dashboard: `docs/planning-workflow.md`

- Roadmap/status: `docs/phases.md`
- Architecture: `docs/architecture.md`
- Engineering/testing: `docs/engineering-rules.md`
- UI design and screen mockups: `docs/ui-design.md`
- Deployment/workspaces: `docs/deployment.md`
- Architectural decisions: `docs/decisions/`
- Complete original brief: `docs/Travelmind-knowledge.md`

Install dependencies from the monorepo root. Never commit `node_modules`, build output, local environment files, or secrets.
