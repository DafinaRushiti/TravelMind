# ADR 0003: Preserve User Identity Through the API

- Status: Implemented for profile endpoints; extend to future application endpoints
- Date: 2026-09-22

## Context

Manual actions and AI tools must use the same Express services, while Supabase Auth handles sessions and PostgreSQL RLS protects each user's data. The backend must preserve the caller's identity when accessing Supabase.

## Decision

React uses Supabase Auth for sign-in/session refresh and sends its access token to Express in the Authorization bearer header. Express verifies the token using the supported Supabase verification API (for example `auth.getClaims(token)`), including expected project/issuer, audience, and expiry checks. Decoding alone or trusting a client-supplied user ID is insufficient.

Ordinary database access uses a request-scoped Supabase client with the public application key and the verified user's bearer token. Never mutate a global client's authorization header between requests. Application data flows through Express; browser Supabase usage is for authentication.

Use a separate administrative client only for explicitly justified privileged operations. No ordinary trip or AI service defaults to service-role authorization.

## Consequences

Supabase supplies authentication and enforces the policies we write; custom authentication infrastructure is unnecessary. Service-role authorization bypasses RLS, so keeping the key secret alone does not ensure user isolation.

A browser can still call an exposed Supabase Data API directly. The Express convention is not a security barrier: database grants, RLS, constraints, and restricted mutation functions must preserve ownership and important invariants even when Express is bypassed. Test this directly with two users and an unauthenticated caller. Where direct table writes would bypass revision/atomicity rules, restrict those writes and expose narrowly authorized functions.

Public Supabase configuration will be added to the client environment example during authentication implementation. Public keys are distinct from service-role secrets.

Sources checked 2026-09-22: [Supabase JWT verification](https://supabase.com/docs/guides/auth/jwts), [getClaims](https://supabase.com/docs/reference/javascript/auth-getclaims), and [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security).
