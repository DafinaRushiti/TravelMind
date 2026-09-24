# Place data and persistence decision

Status: Geoapify Free selected for saved POIs on 2026-09-23 in [ADR 0004](decisions/0004-use-geoapify-for-saved-pois.md). Authenticated POI and Mapbox destination searches, dashboard and Explore maps, owner-scoped saved places, and verified place-backed itinerary stops are implemented. Map selection passes mocked tests; a signed-in browser smoke check of live tiles remains for product polish. Recheck current terms before public deployment.

## Verified provider behavior

- Mapbox Search Box supplies POI search. Its API documentation says returned data is for temporary use and directs customers needing stored position data to contact Mapbox sales.
- Mapbox Geocoding v6 supports permanent results with `permanent=true`, subject to account eligibility (a valid credit card or enterprise contract). Temporary geocoding results cannot be cached.
- Geocoding v6 does not supply POIs. Permanent geocoding is therefore not a replacement for saving searched restaurants or attractions.

Sources: [Search Box restrictions](https://docs.mapbox.com/api/search/search-box/), [Geocoding storage and feature types](https://docs.mapbox.com/api/search/geocoding/). Recheck these before integration; account-specific permissions have not been verified.

## Selected saved-POI source: Geoapify Free

Geoapify was identified as the preferred candidate on 2026-09-22 and selected on 2026-09-23 after the coverage and terms check below. Backend search, verified save, and saved-place display are implemented.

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

A five-result Barcelona sample on 2026-09-24 contained no photo/image fields and no ratings; one result exposed a wiki reference. Geoapify Place Details documents descriptions and wiki references but does not provide a dependable photo or rating field for every POI. Phase P11-T10 therefore requires a separate licensed image source, verified place matching, attribution, and a fallback. Do not infer a rating or use unrelated search images. Ratings remain optional until a provider and its terms are explicitly selected.

The first photo enrichment slice uses Geoapify's place-details `wiki_and_media.image` only when it points to a Wikimedia Commons upload. The backend asks Commons for the actual file thumbnail and license/author metadata before returning it; otherwise the UI shows a neutral fallback. Image requests are lazy in the client, and results have a bounded in-memory cache. This does not guarantee a photo for every place. Sources: [Geoapify Place Details](https://apidocs.geoapify.com/docs/place-details/), [MediaWiki imageinfo](https://www.mediawiki.org/wiki/API:Imageinfo), [Commons machine-readable data](https://commons.wikimedia.org/wiki/Help:Machine-readable_data).

Photo-source review, 2026-09-24: a JavaScript image library cannot make missing POI photos available. The free-first approach remains Wikimedia Commons, now with a second exact-place path: when Geoapify supplies a Wikidata ID but no usable direct Commons image, Express requests that item's Wikidata `P18` image, verifies its `P625` coordinates are within 1.5 km of the Geoapify place, and validates the actual Commons thumbnail, author, and supported free license. It fails closed to the neutral placeholder if the link, location, license, or photo is missing. This improves landmark coverage without pretending a generic city photo depicts a specific restaurant. No extra client key, paid subscription, or npm image package is needed. Wikimedia API calls identify TravelMind through a User-Agent and remain bounded/cached. Sources: [Geoapify wiki/media fields](https://apidocs.geoapify.com/docs/place-details/), [Wikidata entity claims API](https://www.mediawiki.org/wiki/API:Presenting_Wikidata_knowledge), [Commons license metadata](https://commons.wikimedia.org/wiki/Help:Machine-readable_data), [Wikimedia API access policy](https://www.mediawiki.org/wiki/Wikimedia_APIs/Access_policy).

Google Places Photos is not adopted: it requires billing, has photo and attribution rules, and its Places data has caching and map-display restrictions that complicate mixing it into this Geoapify/Mapbox stack. Unsplash has attractive generic destination photography, but keyword search does not prove a photo depicts an exact POI; its API also requires registration, hotlinking, attribution, and a demo-mode rate limit. Use a separately reviewed, licensed destination image for a city hero if desired, not as an exact-place fallback. Sources: [Google Place Photos](https://developers.google.com/maps/documentation/places/web-service/place-photos), [Google Places policies](https://developers.google.com/maps/documentation/places/web-service/policies), [Unsplash API](https://unsplash.com/documentation), [Unsplash API terms](https://unsplash.com/api-terms).

The P5-T8 evaluation and the Phase 5 place linkage are complete. No paid subscription is selected.

Save verification uses the Geoapify Places `place_id` as the persisted external ID and queries Place Details with that ID. A live sample on 2026-09-23 found that the returned `details` feature can carry a different `place_id` even when its name and coordinates match the searched place. Therefore, the backend validates the returned named details feature but does not require its `place_id` to equal the lookup ID; it keeps the original Places ID for later lookups and deduplication.

The Phase 5 destination endpoint uses temporary Mapbox Geocoding v6 city results; it does not persist them. Explore displays them alongside a Mapbox map, as required by Mapbox's geocoding terms. The server's `MAPBOX_ACCESS_TOKEN` is separate from the browser token: Mapbox URL-restricted tokens rely on a browser referrer and generally cannot be used from a server process. The browser map uses a public token in `VITE_MAPBOX_ACCESS_TOKEN`; local development must allow `http://localhost:5173` if that token is URL-restricted. Sources: [Mapbox Geocoding API](https://docs.mapbox.com/api/search/geocoding/) and [token URL restrictions](https://docs.mapbox.com/accounts/guides/tokens/).

## Implementation boundary

Keep Mapbox for maps and routing as planned. For persisted destination city/address results from Mapbox, use eligible permanent geocoding and record provenance. Do not treat temporary Mapbox Search Box POIs as saved-place data.

Geoapify Free is the selected saved-POI provider under ADR 0004. Mapbox remains the map/routing provider. Only the narrow stored fields recorded in that decision are persisted.

The original `trip_items` and `favorites` place fields are provisional. Use the narrow Geoapify fields and attribution in ADR 0004; do not assume a Mapbox Search Box ID, re-fetch, or copied text avoids Mapbox's storage restrictions. Avoid durable provider payload logs.

Record the source/API, permitted fields, retrieval timestamp, and attribution requirements in `docs/database.md` when the place schema is implemented. Keep access behind a small place service; a generalized multi-provider framework is unnecessary.
