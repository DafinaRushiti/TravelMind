# Place data and persistence decision

Status: investigation completed 2026-09-22; permanent POI storage arrangement remains unresolved. No provider integration or commercial agreement exists in this repository.

## Verified provider behavior

- Mapbox Search Box supplies POI search. Its API documentation says returned data is for temporary use and directs customers needing stored position data to contact Mapbox sales.
- Mapbox Geocoding v6 supports permanent results with `permanent=true`, subject to account eligibility (a valid credit card or enterprise contract). Temporary geocoding results cannot be cached.
- Geocoding v6 does not supply POIs. Permanent geocoding is therefore not a replacement for saving searched restaurants or attractions.

Sources: [Search Box restrictions](https://docs.mapbox.com/api/search/search-box/), [Geocoding storage and feature types](https://docs.mapbox.com/api/search/geocoding/). Recheck these before integration; account-specific permissions have not been verified.

## Preferred candidate: Geoapify Free

Recorded 2026-09-22: evaluate **Geoapify's free plan for saved restaurants and attractions**, while retaining Mapbox for maps and routing. This is the preferred candidate, not an implemented integration or a finalized provider switch.

The pricing checked during the review lists $0, 3,000 credits/day, and no credit card required. Credits are not necessarily equivalent to requests. The Places API permits storing results, subject to applicable attribution and underlying data-license obligations. Sources: [Geoapify pricing](https://www.geoapify.com/pricing/) and [Places API](https://www.geoapify.com/places-api/). Recheck these terms before adoption.

Before finalizing place-related database fields, test restaurant/attraction coverage in two or three intended destinations, check available fields, and document attribution/storage requirements. Start with the free plan; no paid subscription is selected. Track this through **P5-T8** in [the roadmap prerequisite section](phases.md#prerequisite---before-phase-3-place-related-schema). Its stable ID is retained, but evaluation precedes the place-related schema work in P3-T10 and P3-T2; actual integration remains in Phase 5.

## Implementation boundary

Keep Mapbox for maps and routing as planned. For persisted destination city/address results, use eligible permanent geocoding and record their provenance. Before persisting POIs, resolve one of these paths:

1. Obtain and document a Mapbox arrangement covering the exact stored POI fields and usage.
2. Propose a separately licensed POI source with suitable persistence rights, coverage, attribution, and cost. This changes the current provider assumption and requires an explicit decision before adoption.

No provider switch is selected by this investigation. Resolve this before implementing saved places, and before finalizing provider-derived columns in Phase 3. Independent authentication, UI, and trip work can proceed.

The original `trip_items` and `favorites` place fields are provisional. Do not assume that storing only an ID, re-fetching later, copying values into AI messages, or labelling copied provider data as user-entered avoids the restrictions. Confirm permitted fields, retention, cache behavior, attribution, and use in AI context for the selected arrangement. Avoid durable provider payload logs.

Once resolved, record the source/API, permitted fields, retrieval timestamp, attribution requirements, and applicable storage arrangement in `docs/database.md`. Keep access behind a small place service; a generalized multi-provider framework is unnecessary.
