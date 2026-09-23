# ADR 0004: Use Geoapify Free for Saved POIs

- Status: Accepted for implementation
- Date: 2026-09-23

## Context

TravelMind needs to save restaurants and attractions. Mapbox Search Box results are intended for temporary use under its published API terms, so their returned POI fields cannot simply be copied into permanent favorites or itinerary records. The user prefers a free-first solution.

## Decision

Use Geoapify Places API on its Free plan for POI search and saved-place data. Keep Mapbox for map rendering and routing. Call Geoapify from the backend and keep `GEOAPIFY_API_KEY` in `server/.env` (and later server-side deployment secrets), never in a `VITE_` variable. Do not use the key for unrelated APIs.

Persist only the fields needed for a saved POI: Geoapify `place_id`, name, coordinates, category, compact address, provider name, and retrieval timestamp. Do not persist whole provider payloads, arbitrary metadata, reviews, or contact data by default. Clearly display OpenStreetMap and Geoapify attribution for Geoapify-derived places, including where saved data is reused. Respect provider credit and rate limits; the free tier is bounded, not unlimited.

## Evidence and limits

The [Geoapify Places API FAQ](https://www.geoapify.com/places-api/) permits caching, storage, and redistribution with attribution; free-plan use requires both OpenStreetMap and Geoapify attribution. The [pricing page](https://www.geoapify.com/pricing/) lists 3,000 daily credits, up to 5 requests/second, no credit card, and limited commercial use. Six small API samples across Barcelona, Rome, and Pristina returned restaurant and sight data; details are in `docs/place-data.md`. These are provider statements and samples, not a legal opinion or an exhaustive quality guarantee. Recheck terms before public deployment and assess usage against the free quota.

## Consequences

Saved-POI fields and provenance can now be defined in Phase 3 migrations. Phase 5 will implement the provider service and UI attribution; routing distance and duration remain Mapbox-derived. If account terms or underlying data rights change, revisit this decision before expanding stored fields or launching commercially.
