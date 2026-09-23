# TravelMind Project

## Current scope

- `client`: React, TypeScript, Vite, Tailwind CSS, React Router, and TanStack Query
- `server`: Node.js, TypeScript, Express, Zod, dotenv, and CORS
- Jest testing in both workspaces
- `GET /api/health` as the initial server endpoint

Supabase, Mapbox, OpenRouter, authentication, database access, trip logic, AI, and place search are intentionally not implemented yet.

## Root commands

```bash
npm install
npm run dev
npm test
npm run build
```

The client runs on `http://localhost:5173`; the server defaults to `http://localhost:3000`.

The ten UI mockups show desktop layouts. Every implemented page must also be usable on mobile and tablet; see `docs/ui-design.md` for responsive behavior and checks.

## Development workflow

Work in small increments, run `npm test` and `npm run build`, then usually commit and push the verified change. Repository-changing Git actions are performed when explicitly requested.

## Dependency layout

Install dependencies once from the repository root. npm workspaces hoist compatible client and server packages into the root `node_modules`, while each workspace continues to own its dependency declarations in its `package.json`.

`client/node_modules/.tmp` may be created by the TypeScript build and contains build cache data, not a second client dependency installation. A missing `server/node_modules` is expected when all server packages can be resolved from the root.

For future Docker deployment, use the repository root as the build context, install from the root lockfile inside multi-stage builds, and exclude all host `node_modules` directories. The full policy is documented in section 63 of `docs/Travelmind-knowledge.md`.

## Planned hosting

- Frontend: deploy the `client` Vite workspace to Vercel.
- Backend: package the `server` Express workspace as a Docker image and deploy it to Google Cloud Run through Artifact Registry.
- Browser API URL: configure `VITE_API_URL` in Vercel with the Cloud Run HTTPS URL.
- Allowed frontend origin: configure `CLIENT_URL` in Cloud Run with the production Vercel domain.
- Secrets: keep backend secrets in Cloud Run configuration or Google Secret Manager, never in Vercel client variables or Docker image layers.

The detailed deployment topology and checklist are documented in section 64 of `docs/Travelmind-knowledge.md`. Docker configuration will be implemented as a separate task when deployment begins.

## References

- Development phases and completion checklist: `docs/phases.md`
- Architecture and integration boundaries: `docs/architecture.md`
- Engineering, testing, and Git rules: `docs/engineering-rules.md`
- UI design guide and ten screen references: `docs/ui-design.md` and `docs/references/ui-mockups/README.md`
- Deployment and workspace guidance: `docs/deployment.md`
- Implemented API contracts: `docs/api.md`
- Architectural decision records: `docs/decisions/`
- Database migration location and workflow: `docs/migrations.md` (`supabase/migrations/`)
- Verified Mapbox storage findings and unresolved POI decision: `docs/place-data.md`
- Database documentation: create `docs/database.md` when Supabase schema work is implemented
- Complete original brief: `docs/Travelmind-knowledge.md`
- Original dashboard inspiration: `docs/references/dashboard-reference.png`
