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

Mapbox Search Box `/retrieve` can request a `photos` attribute set, but those photos are attached to a Mapbox Search Box result and session, not a stored Geoapify `place_id`. Its temporary-use rules make switching the saved-POI provider a separate data and terms decision. Mapbox map tiles and routing do not supply a photo of every searched place. The user-provided comparison is useful for a later city hero or provider review; the present exact-place Commons path remains the safe default. Source: [Mapbox Search Box API](https://docs.mapbox.com/api/search/search-box/).

A small live check on 2026-09-25 queried five returned sights near central Paris and five near central Barcelona. None yielded a verified Commons/Wikidata photo with the current matching and licensing rules. This is a coverage sample, not proof that no Paris or Barcelona POI has a photo. Keep the fallback honest. A separate city hero can use city-level image search with proper license and credit, but it cannot silently serve as an exact photo of an individual restaurant or attraction.

The next free exact-place fallback queries Commons Structured Data for files with a `depicts` (`P180`) statement matching Geoapify's linked Wikidata ID. It only runs after the entity's coordinates match the Geoapify place, checks at most three files, and accepts a thumbnail only after Commons supplies a supported free license, author, and source link. The 200-entry cache and negative-result expiry still bound repeated lookups. The focused service tests pass. A repeated live sample of the first five sights near central Paris and Barcelona still returned zero verified photos in each city. A separate named-landmark lookup returned no Geoapify match for the queried English names and did not test their photos. Sources: [Commons depicts statements](https://commons.wikimedia.org/wiki/Commons:Depicts), [Commons structured search](https://www.mediawiki.org/wiki/Help:Extension:WikibaseCirrusSearch).

Follow-up on 2026-09-25: the old Commons path reached one of ten sampled places after HTTP link handling. The user subsequently chose Google for exact-place photos. The active implementation resolves Geoapify IDs on the server, searches Google Places by name and nearby coordinate, and gives the client a Google place ID only when both match. It accepts up to 350 metres of coordinate variance because providers can pin different entrances or building centroids, while retaining the close name check and choosing the nearest candidate. The client displays Google's media and attribution through Places UI Kit, while Mapbox remains the map. Live provider checks found the exact Google match for Cercle Artístic de Sant Lluc at 264 metres from Geoapify's point, and the configured localhost UI Kit key loaded that place successfully. Signed-in card coverage still needs visual verification, so P11-T10 remains open. Google Text Search Pro and UI Kit Query have separate monthly free allowances and usage charges. Sources: [Text Search](https://developers.google.com/maps/documentation/places/web-service/text-search), [Places UI Kit](https://developers.google.com/maps/documentation/javascript/places-ui-kit/overview), [pricing](https://developers.google.com/maps/billing-and-pricing/pricing).

Final provider change on 2026-09-25: Google UI Kit rendered a place-details panel and Google had photos for too few minor POIs, so it was removed from the active card flow. Pexels supplies broad destination imagery searched from the verified place name and destination. These stock results are not guaranteed to depict an obscure POI, so every card labels them as travel inspiration for the destination and includes photographer/Pexels links. The user selected this visual-coverage tradeoff after comparing it with strict matching, which left nearly every card empty. The server-only key, 200-entry cache, lazy client requests, and one-hour negative cache bound usage. A live five-card Barcelona sample returned credited images for all five results. Sources: [Pexels API documentation](https://www.pexels.com/api/documentation/), [Pexels API page](https://www.pexels.com/api/).

The P5-T8 evaluation and the Phase 5 place linkage are complete. No paid subscription is selected.

Save verification uses the Geoapify Places `place_id` as the persisted external ID and queries Place Details with that ID. A live sample on 2026-09-23 found that the returned `details` feature can carry a different `place_id` even when its name and coordinates match the searched place. Therefore, the backend validates the returned named details feature but does not require its `place_id` to equal the lookup ID; it keeps the original Places ID for later lookups and deduplication.

The Phase 5 destination endpoint uses temporary Mapbox Geocoding v6 city results; it does not persist them. Explore displays them alongside a Mapbox map, as required by Mapbox's geocoding terms. The server's `MAPBOX_ACCESS_TOKEN` is separate from the browser token: Mapbox URL-restricted tokens rely on a browser referrer and generally cannot be used from a server process. The browser map uses a public token in `VITE_MAPBOX_ACCESS_TOKEN`; local development must allow `http://localhost:5173` if that token is URL-restricted. Sources: [Mapbox Geocoding API](https://docs.mapbox.com/api/search/geocoding/) and [token URL restrictions](https://docs.mapbox.com/accounts/guides/tokens/).

## Implementation boundary

Keep Mapbox for maps and routing as planned. For persisted destination city/address results from Mapbox, use eligible permanent geocoding and record provenance. Do not treat temporary Mapbox Search Box POIs as saved-place data.

Geoapify Free is the selected saved-POI provider under ADR 0004. Mapbox remains the map/routing provider. Only the narrow stored fields recorded in that decision are persisted.

The original `trip_items` and `favorites` place fields are provisional. Use the narrow Geoapify fields and attribution in ADR 0004; do not assume a Mapbox Search Box ID, re-fetch, or copied text avoids Mapbox's storage restrictions. Avoid durable provider payload logs.

Record the source/API, permitted fields, retrieval timestamp, and attribution requirements in `docs/database.md` when the place schema is implemented. Keep access behind a small place service; a generalized multi-provider framework is unnecessary.

## Guide coverage refinement, 2026-09-27

Name searches now include the city and country and recognize Prishtina/Pristina spelling variants. An exact-title article without coordinates can qualify when its excerpt explicitly names the trip city; conflicting coordinates still reject a match. A failed nearby lookup no longer prevents name searches. This remains Wikipedia retrieval plus matched Geoapify details, not general web search. Official venue and tourism web retrieval is pending and must validate venue identity before using excerpts.

Place-photo queries now use the address's city/country as destination inspiration, excluding business names such as Aurora that can retrieve unrelated subjects. A new cache-key version bypasses earlier name-based results. Missing locality uses a neutral fallback; these images still do not verify an exact venue.
Source retrieval searches nearby English Wikipedia articles, then up to five name-and-city candidates per supported language (English plus the destination country's mapped language). All results retain name, coordinate and ambiguity checks. Restaurant stops additionally require dining-related source content. A branch is not automatically assigned a chain's history. Coverage is still limited for small businesses; missing matches show saved location/provider details and do not invent history. Sources: [MediaWiki Search](https://www.mediawiki.org/wiki/API:Search), [MediaWiki Geosearch](https://www.mediawiki.org/wiki/API:Geosearch).
Journey cards again display the existing Pexels photo with its travel-inspiration and credit labels. This does not change photo matching.

## Exact-photo decision and metadata cache, 2026-09-27

[ADR 0005](decisions/0005-label-destination-photos-and-cache-pexels-metadata.md) confirms destination-inspiration photography as the current product choice. Pexels keyword results cannot establish exact venue identity, even when the query contains a verified place name. Venue-specific guide claims must come from matched factual sources, not from these images. Ratings remain absent.

Pexels [recommends caching returned URLs for about 24 hours](https://help.pexels.com/hc/en-us/articles/900006470063-What-steps-can-I-take-to-avoid-hitting-the-rate-limit). The server now coalesces simultaneous requests and can share selected URL/credit metadata across instances in `pexels_photo_cache` when its migration and server-only service-role key are configured. No image binaries are copied; visible Pexels/photographer credit remains required. The older in-memory cache remains as a fallback. Hosted rollout and measured cross-instance results remain to verify.


## Discovery pagination and long walking routes

Automatic selection can page Geoapify results with validated offsets instead of taking only the first twenty results per category. Discovery remains near the verified destination and deduplicates IDs; no-progress and exhausted pages stop pagination. Longer day routes use overlapping Mapbox batches of at most 25 waypoints, combining the real legs, geometry, distance and duration. See [Geoapify pagination](https://apidocs.geoapify.com/how-to/place-discovery/paginate-place-results/) and [Mapbox Directions limits](https://docs.mapbox.com/api/navigation/directions/).

Geoapify can return a `name` field that is null or numeric even in an HTTP 200 Places response. Discovery ignores those unnamed entries while retaining valid named places; a single malformed name no longer fails the entire search. Other place IDs, coordinates and response structure remain validated.
Some named Places results have no primary `name` in the matching place-details feature. Re-verification now uses Geoapify's English `name_international.en` for that same details feature when available, while retaining the requested place ID and coordinates. An entry with no usable provider name still fails verification.

Place discovery also requests English provider data and prefers `name_international.en` for display. When the English and native names differ, search results include `originalName` so the UI can show both. Some provider records have no English name; their original script remains visible rather than substituting an unverified AI translation. Place identifiers and verification do not depend on the display language.

## Broader place explanations (P12-T17)

The journey guide first searches Wikipedia. If it has no matched article, Express uses the existing OpenRouter key/model with the Exa web-search server tool. One request permits one search, five results and 2,000 characters per result. Only provider citation excerpts are evidence; model search summaries are discarded. No arbitrary web page is fetched by Express.

Accepted publishers are a venue website from matched Geoapify details, reviewed tourism/heritage domains (Prizren tourism and Cultural Bridge, Prizren/Prishtina municipalities, YesMilano, VisitBerlin, Italia and UNESCO World Heritage), and Wolt business listings. Source links show the publisher/type; the attribution field is not a grant to reuse web photographs. Additional reviewed domains can be configured with `PLACE_GUIDE_TRUSTED_DOMAINS`. Place name and city must match, including Prishtina/Pristina aliases. Similar listing names, conflicting cities, adjacent businesses and chain pages without branch-address evidence are rejected. Chain facts must never be presented as branch history. Listings support attributed venue details, not independently verified historical claims, menus, bookings or current opening hours.

`PLACE_GUIDE_WEB_SEARCH=false` disables paid fallback. Search uses OpenRouter credits and the existing quota reservation before any paid retrieval. Process-local source caching stores up to 128 entries, coalesces requests, expires matches after six hours and missing results after 15 minutes; it does not share cache entries across Cloud Run instances. Provider outages are not cached. Nothing new is stored in Supabase. Photos continue to be destination inspiration, not venue evidence.

Live source and explanation checks on 2026-09-27 matched Aurora in Pristina, Sinan Pasha Mosque in Prizren and Brandenburg Gate in Berlin. Spontini in Milan lacked an accepted branch-specific result and retained saved-details fallback. Broad web retrieval improves coverage without promising that every stop has a reliable source. Provider server tools are beta; deployment needs working OpenRouter credits/settings and a restarted/redeployed backend.

Provider contract: [OpenRouter web-search server tool](https://openrouter.ai/docs/guides/features/server-tools/web-search).
