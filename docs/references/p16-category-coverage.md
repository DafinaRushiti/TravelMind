# P16 category coverage — 1 October 2026

Read-only Geoapify Places samples used the same 2 km radius, 20-result limit, English preference and proximity bias as TravelMind. `node e2e/geoapify-category-sample.cjs` sampled Paris, Dublin, Pristina and Florence; `TM_SAMPLE_COASTAL=1` sampled Barcelona, Ibiza, Vlorë and Dhërmi. Counts are returned/named in the first page, not city-wide totals or availability guarantees.

| Category | Paris | Dublin | Pristina | Florence | Decision |
| --- | ---: | ---: | ---: | ---: | --- |
| Museums | 20/20 | 20/20 | 7/7 | 20/19 | Include with culture |
| Culture | 20/19 | 20/20 | 13/13 | 20/17 | Include with museums; contains galleries, theatres and arts venues |
| Escape games | 20/20 | 4/4 | 0/0 | 3/2 | Do not add; user rejected the sparse activity choice |
| Bowling | 1/1 | 1/1 | 0/0 | 0/0 | Too sparse |
| Activity parks | 5/5 | 0/0 | 0/0 | 0/0 | Too sparse; sample includes a misleading childcare venue |

| Category | Barcelona | Ibiza | Vlorë | Dhërmi | Decision |
| --- | ---: | ---: | ---: | ---: | --- |
| Beaches | 3/3 | 2/2 | 0/0 | 2/2 | Include, with an empty state when center coverage is missing |
| Aquariums | 1/1 | 0/0 | 0/0 | 0/0 | Too sparse |
| Zoos | 1/1 | 0/0 | 0/0 | 0/0 | Too sparse |
| Miniature golf | 0/0 | 0/0 | 0/0 | 0/0 | Do not add |
| Water parks | 0/0 | 0/0 | 0/0 | 0/0 | Do not add |

The added filters are `museums` → `entertainment.museum,entertainment.culture` and `beaches` → `beach`. Both keep Geoapify IDs and attribution, require a verified destination for Guide and trip search, and use the existing manual selection and exact review. The current 2 km center radius can miss a beach elsewhere in the destination; expanding it globally would change walking and nearby expectations, so no radius change was made. A result's presence does not verify access, opening hours, booking, swimming safety, or suitability for a specific date.

The sample made 40 Places requests. Geoapify's [Places API pricing](https://apidocs.geoapify.com/docs/places/) says a result page of up to 20 costs approximately one credit; this sample therefore used approximately 40 credits. A user opening one additional category adds one bounded request, with further requests only when they search again. Provider plans, quotas and pricing can change.

Automatic planning remains unchanged for this phase. Museums and cultural venues have different visit durations and opening constraints; beaches can depend on weather and access. Users can choose and schedule them manually or through guided day review. The automatic planner does not yet add them because it would need category-specific duration and availability rules, plus route verification, to place them reliably. This is a scheduling rule we can add later, not a limitation of Geoapify.
