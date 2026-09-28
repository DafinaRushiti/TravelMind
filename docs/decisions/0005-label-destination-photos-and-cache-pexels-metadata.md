# ADR 0005: Keep destination photography clearly labelled

Date: 2026-09-27
Status: Accepted

## Decision

TravelMind keeps Pexels images as **destination inspiration** on cards and in the journey. A keyword search, even when it includes a verified Geoapify place name and city, does not establish that a photo depicts that exact venue. The UI must retain the destination-inspiration label and photographer/Pexels links. A missing result uses a neutral fallback. No venue photo claim or rating is inferred from the search result.

The app may show an exact-place image in the future only when a place-linked provider identity, image license, and attribution are independently verified. This is separate from the current destination imagery.

Pexels URL and credit metadata is cached for up to 24 hours; a miss is cached for one hour. The shared cache stores metadata only, never copies image files. The server keeps the API key. [Pexels recommends caching response URLs for about 24 hours](https://help.pexels.com/hc/en-us/articles/900006470063-What-steps-can-I-take-to-avoid-hitting-the-rate-limit) and requires [prominent Pexels and photographer credit](https://www.pexels.com/api/documentation/).

## Reason

The previously tested strict Wikimedia and Google matching paths left most minor POIs without a usable photograph. TravelMind needs honest visual coverage for exploration while preserving trust in place-specific facts and explanations. Photos are presentation, not evidence for the guide.
