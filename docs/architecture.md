# TravelMind Architecture

This document summarizes the architecture that implementation work must preserve. The complete source brief remains in `Travelmind-knowledge.md`.

## Technology stack

- Client: React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query
- API: Node.js, TypeScript, Express, Zod, dotenv, CORS
- Database and authentication: Supabase PostgreSQL, Supabase Auth, Row Level Security
- Maps and routing: Mapbox GL JS, Directions, Matrix, and Optimization APIs where appropriate
- Saved POI source: Geoapify Places API Free under [ADR 0004](decisions/0004-use-geoapify-for-saved-pois.md)
- AI: OpenRouter, accessed only through the backend
- Tests: Jest, React Testing Library, jest-dom, and Supertest

## System boundary

```text
React client
    |
    | REST API
    v
Express backend
    |
    +--> Supabase
    +--> OpenRouter
    `--> Mapbox
```

The client never receives private service credentials. OpenRouter and sensitive Mapbox operations belong on the server.

Express is TravelMind's application backend. The browser uses Supabase only for Auth sign-in and session refresh; all intended application data requests, including trips and profiles, go through Express. Express uses Supabase PostgreSQL as the database with the caller's verified identity. Narrow PostgreSQL functions provide atomic transactions and ownership checks where direct table writes are intentionally closed. Because exposed RPC wrappers can still be called directly through Supabase's Data API, they must enforce authorization themselves; the React app does not call them directly. No Supabase Edge Functions are part of the current backend.

## Business-logic boundary

The [approved planning workflow](planning-workflow.md) makes AI Guide the main entry point without changing the Express/Supabase boundary. Implement its unbuilt behavior through the tasks in Phases 8–10. Backend discovery uses Geoapify POIs; Mapbox supplies maps, destination search, and route calculations. Favorites are optional; suggestion candidates must be verified without requiring favorite rows. Resolve destination timezones from an authoritative geographic source, never from model output.

The existing-trip proposal design below must be extended for new-trip creation: a new-trip proposal has no existing trip revision, carries validated destination/dates/day/stop data, and records the created trip ID on application. Confirmation must create the trip and accepted itinerary atomically and return the same recorded result on retries. Define ownership, expiry, constraints, and migration tests before implementation; no new schema is implied by this document. Structured planning context and fixed commitments must be validated server-side, and trip mutations from both manual and AI actions must reuse shared business services.

Manual UI operations and AI-requested operations must call the same backend services. For example, both a form action and an approved AI tool call should eventually invoke the same trip service method.

The AI may interpret intent and request controlled tools. It must not:

- access the database directly
- bypass authentication or authorization
- invent database identifiers, saved state, distances, routes, or permissions
- directly persist a model response without schema and business validation

The backend validates inputs with Zod, checks authorization, invokes external systems, performs calculations, and persists changes.

## Core domains

- Authentication and profiles
- Trips, trip days, and itinerary items
- Places and favorites
- Map interaction and routing
- AI conversations, structured outputs, and controlled tool calls

Keep domain logic inside feature or service boundaries. Do not introduce microservices, repository abstractions, dependency-injection frameworks, GraphQL, Redis, or other infrastructure unless a later requirement justifies it.

## Source layout

The folders reflect responsibilities already used in the application:

```text
server/src/
  app.ts, index.ts          Express wiring and startup
  config/                   Startup configuration and its tests
  middleware/               Authentication, request IDs, and HTTP errors
  routes/                   Express endpoints, request validation, status codes
  services/                 Trip, itinerary, favorite, and provider operations
  db-tests/                 Local database and RLS integration tests

client/src/
  App.tsx, main.tsx         Routing and startup
  pages/                    Route-level screens and their tests
  components/               Shared UI, including MapboxMap and shadcn/ui
  layouts/                  Shared page layout
  services/                 Authenticated API calls and shared trip/profile/place contracts
  lib/                      Small configuration and utility modules
  test/                     Jest setup
```

`app.ts` mounts route modules. Routes call services and middleware; services do not import routes. Route-local Zod schemas stay beside the handler until they are genuinely shared. React pages compose shared components and call services for application data; Supabase Auth uses the configured browser SDK. Pages do not import other pages for shared types or requests, and shared components do not depend on pages. Keep tests beside the code they cover, except database integration tests in `server/src/db-tests`. Add a new folder only when actual code needs a distinct responsibility; Express routes already serve as the controller layer.

## Data ownership and security

Supabase Row Level Security must be enabled and tested. Users may access only their own data or data explicitly shared with them. The service-role key must never appear in frontend code.

Mapbox calculates physical routes, distance, and travel duration. AI may reason about preferences and constraints using those results but must not substitute estimates for real routing data.

## Implementation decisions from the architecture review

These are planned guarantees, not currently implemented capabilities. Implement them within the phases listed in `phases.md`.

### Authentication and database access

Follow [ADR 0003](decisions/0003-user-scoped-database-access.md): Supabase Auth manages sessions; React sends the token to Express; Express verifies it and makes user-scoped Supabase requests. RLS policies and database grants remain essential even if ordinary UI requests go through Express. Browser map rendering also communicates directly with Mapbox using public configuration; the diagram above shows application service boundaries, not every network request.

### Database correctness and time

Use [root-level migrations](migrations.md). Define ownership foreign keys, deletion behavior, indexes for ownership/parent lookups, and database constraints alongside tables. Enforce unique dates/day numbers per trip, unique item positions per day, positive visit durations, and valid date ranges. Validate cross-table rules in authorized mutation functions where ordinary CHECK constraints cannot express them.

For the initial single-destination trip model, store an IANA destination timezone, calendar dates as `date`, optional visit start times as local `time`, and audit timestamps as `timestamptz`. Never interpret itinerary times in the viewer's browser timezone. Define handling of ambiguous/nonexistent daylight-saving times before converting local appointments into instants, and test it. Do not infer timezone from an LLM or a fixed UTC offset.

Multi-row saves, moves, and reorders must commit atomically. Use a narrowly scoped PostgreSQL function invoked through Supabase RPC for these operations; separate HTTP writes do not form one transaction. Prefer security-invoker functions and explicit execute grants. Any required security-definer function needs a fixed search path, explicit caller/ownership checks, and restricted grants. Arrange uniqueness checks so valid reorders do not fail on intermediate positions.

Maintain a monotonically increasing trip revision for itinerary-affecting mutations. Compare and increment it in the same database transaction; return a conflict when the expected revision is stale. Prevent alternate write paths from skipping revision updates. Do not hold a database transaction open while calling AI or Mapbox.

### AI proposals and safe application

Read-only search and routing tools require no change confirmation. For the initial implementation, every AI-requested persisted trip change must be presented as a validated proposal and explicitly confirmed through the UI.

Persist the exact proposed operations with their owner, target trip, base revision, expiry, and application state. Confirmation references that proposal, not newly generated model text. Revalidate authorization and constraints when applying it. The database transaction must apply the operations, increment the revision, and record completion together. A repeated confirmation returns the recorded result without applying twice; a stale/expired proposal requires a fresh preview. The model cannot grant consent.

External/model text remains untrusted even when it passes a structural schema: tools use an allowlist and receive only the minimum necessary context. Tool authorization always derives from the authenticated request.

### Provider execution and cost

Use configurable outbound deadlines within an overall request budget. Bound retries with backoff for transient failures on safe operations; never blindly retry mutations or potentially billed AI requests. Bound input sizes, output tokens, tool steps, and concurrent AI requests per user. Implement atomic database-backed usage reservations for application-wide AI quotas; in-memory counters alone cannot enforce limits across instances. Quota exhaustion must stop new work.

Start with bounded synchronous requests. Propagate cancellation to supported provider clients and prevent new operations after cancellation; a disconnected browser is not proof that a database commit failed. Use recorded proposal state to resolve ambiguous outcomes. Add durable jobs only if measured execution requirements justify them. Test partial provider failures without corrupting saved data.

### API contracts and client state

Use explicit Zod request/response schemas and a consistent error envelope containing a stable code, safe message, and request ID. Use HTTP 401/403/409/429 appropriately, without exposing private resource details. Bound list sizes and document pagination when list endpoints are introduced. Keep `api.md` limited to implemented contracts.

TanStack Query owns fetched server state; component state owns temporary UI selection and drafts. Successful manual and AI mutations invalidate affected queries. Clear user-specific cached data on account changes/logout. Maintain compatibility across independent client/API deployments; share only public DTOs/schemas if a shared workspace becomes justified.

### Place storage dependency

Follow [the verified place-data investigation](place-data.md). Permanent geocoding and POI search have different capabilities and storage conditions. Saved-place persistence is gated on a documented compatible arrangement.
