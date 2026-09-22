# TravelMind Architecture

This document summarizes the architecture that implementation work must preserve. The complete source brief remains in `Travelmind-knowledge.md`.

## Technology stack

- Client: React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query
- API: Node.js, TypeScript, Express, Zod, dotenv, CORS
- Database and authentication: Supabase PostgreSQL, Supabase Auth, Row Level Security
- Maps and places: Mapbox GL JS, Search, Directions, Matrix, and Optimization APIs where appropriate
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

## Business-logic boundary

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

## Data ownership and security

Supabase Row Level Security must be enabled and tested. Users may access only their own data or data explicitly shared with them. The service-role key must never appear in frontend code.

Mapbox calculates physical routes, distance, and travel duration. AI may reason about preferences and constraints using those results but must not substitute estimates for real routing data.
