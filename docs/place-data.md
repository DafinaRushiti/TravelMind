# Place data and persistence decision

Status: Geoapify Free selected for saved POIs on 2026-09-23 in [ADR 0004](decisions/0004-use-geoapify-for-saved-pois.md). Provider integration is not implemented yet. Recheck current terms before public deployment.

## Verified provider behavior

- Mapbox Search Box supplies POI search. Its API documentation says returned data is for temporary use and directs customers needing stored position data to contact Mapbox sales.
- Mapbox Geocoding v6 supports permanent results with `permanent=true`, subject to account eligibility (a valid credit card or enterprise contract). Temporary geocoding results cannot be cached.
- Geocoding v6 does not supply POIs. Permanent geocoding is therefore not a replacement for saving searched restaurants or attractions.

Sources: [Search Box restrictions](https://docs.mapbox.com/api/search/search-box/), [Geocoding storage and feature types](https://docs.mapbox.com/api/search/geocoding/). Recheck these before integration; account-specific permissions have not been verified.

## Selected saved-POI source: Geoapify Free

Geoapify was identified as the preferred candidate on 2026-09-22 and selected on 2026-09-23 after the coverage and terms check below. Integration has not been implemented.

The pricing checked during the review lists $0, 3,000 credits/day, and no credit card required. Credits are not necessarily equivalent to requests. The Places API permits storing results, subject to applicable attribution and underlying data-license obligations. Sources: [Geoapify pricing](https://www.geoapify.com/pricing/) and [Places API](https://www.geoapify.com/places-api/). Recheck these terms before adoption.

Rechecked 2026-09-23: Geoapify still lists 3,000 daily free credits, up to 5 requests/second, and "Limited Commercial Use" on the free tier. Its Places API FAQ explicitly permits caching, storing, and redistributing results, but requires OpenStreetMap attribution and additionally Geoapify attribution on the free tier. A Places query of up to 20 results normally costs one credit; larger responses cost more. These are provider statements, not a guarantee that every individual result has the same underlying license. Sources: [pricing](https://www.geoapify.com/pricing/), [Places storage and attribution FAQ](https://www.geoapify.com/places-api/), [credit details](https://www.geoapify.com/pricing-details/).

The coverage check below used a server-only Geoapify API key. Keep provider-derived columns limited to the approved, attributed fields in ADR 0004.

Coverage sample on 2026-09-23 used the user's server-only key, six Places API searches with a 2 km radius and a 20-result limit around each city center. No key or raw response was saved:

| City | `tourism.sights` | `catering.restaurant` |
| --- | ---: | ---: |
| Barcelona | 20/20 named | 19/20 named |
| Rome | 20/20 named | 20/20 named |
| Pristina | 20/20 named | 20/20 named |

These counts hit the query limit, so they show usable sample coverage, **not** exhaustive place counts or a quality/ranking guarantee. Names in the first results ranged from landmarks/memorials to small local venues. A sampled response included `place_id`, `name`, `lat`, `lon`, `categories`, address fields, and `datasource.sourcename=openstreetmap`. Store only the fields needed for the feature, plus provenance and retrieval time; do not store raw `details` payloads by default. Attribution to both OpenStreetMap and Geoapify is required on the free plan. The user approved the free-first choice; see ADR 0004.

The P5-T8 evaluation is complete; actual integration remains in Phase 5. No paid subscription is selected.

## Implementation boundary

Keep Mapbox for maps and routing as planned. For persisted destination city/address results from Mapbox, use eligible permanent geocoding and record provenance. Do not treat temporary Mapbox Search Box POIs as saved-place data.

Geoapify Free is the selected saved-POI provider under ADR 0004. Mapbox remains the map/routing provider. Finalize only the narrow stored fields recorded in that decision; provider API and UI integration remain Phase 5 work.

The original `trip_items` and `favorites` place fields are provisional. Use the narrow Geoapify fields and attribution in ADR 0004; do not assume a Mapbox Search Box ID, re-fetch, or copied text avoids Mapbox's storage restrictions. Avoid durable provider payload logs.

Record the source/API, permitted fields, retrieval timestamp, and attribution requirements in `docs/database.md` when the place schema is implemented. Keep access behind a small place service; a generalized multi-provider framework is unnecessary.
