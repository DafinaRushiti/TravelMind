# AI-guided trip planning

Approved product direction, 2026-09-24. This document defines the target user journey; implementation status lives in [phases.md](phases.md). It supersedes the manual-first journey in earlier mockups and the historical brief. It does not declare new API contracts or database tables implemented.

## Primary journey

1. **Describe the trip in AI Guide.** Accept destination, dates, interests, pace, and fixed commitments in natural language. Ask only for missing or ambiguous information that affects the plan, including an unspecified year or unclear destination. Show extracted details for correction.
2. **Build a visible trip preview.** Resolve the selected destination and IANA timezone through verified geographic data. Show one day for each date in the inclusive trip range. A user should not need to type a timezone or create each day manually. Remain within the initial single-destination model.
3. **Choose real places.** Backend tools discover Geoapify POIs for the destination. Offer a small set of place cards with reasons for the suggestions and Include, Show another, and View on map actions. Saved places may inform suggestions but are never a prerequisite. Never use model-invented place IDs or imply that unverified opening hours, prices, ratings, or availability are confirmed.
4. **Plan around commitments.** A request such as “I have a Louvre booking on October 2 at 10:00” becomes a user-reported fixed commitment after resolving its date and place. Preserve it when regenerating surrounding activities. It is not proof of a booking or a request to book. Ask for necessary duration details; label flexible visit durations as suggestions. Use Mapbox travel times and distances to check the schedule and walking preferences; explain conflicts rather than silently moving fixed stops.
5. **Review and confirm.** Place choices and chat changes update a clearly labeled preview. Show the trip, dates, stops, times, and changes that will be saved. Explicit confirmation creates the trip and its days/accepted itinerary together, or applies an exact change to an existing trip. Including a suggestion in a preview is not confirmation to persist it. Stored proposal metadata may precede confirmation; actual trip changes must not.
6. **Continue from the dashboard.** Before departure show the next upcoming trip and Continue planning. During its dates show today's plan, map, and walking summary in the destination's local date. Resume the same trip and selected day in Guide, Plan, and Map. After the trip, retain it in My Trips.

## Page responsibilities

| Page | Main responsibility |
| --- | --- |
| AI Guide | Primary planning workspace: conversation, real choices, preview, confirmation |
| My Trips / trip details | Find saved trips; review itinerary and route; make quick manual edits; continue with AI |
| Dashboard | Surface the relevant real trip and today's plan; offer an explicit trip switcher |
| Explore | Browse freely and add a place directly to a chosen trip/day, or save it for later |
| Saved Places | Optional personal collection with direct Add to trip; never a required planning step |

For automatic dashboard selection, use saved trips whose date range contains today in their own destination timezone, then the earliest future trip. An explicit completed status excludes a trip from automatic selection. If trips overlap, use a stable default and expose the choice; never combine their stops. A trip's editable draft/status is distinct from the date-derived “upcoming” or “during your trip” presentation, so users need not change a status to see their dated trip. If none qualifies, offer Continue planning a draft or Plan a trip. An active trip with no stops today shows a genuine empty state and Plan today. Demo Barcelona content must not appear as the user's itinerary. Implement and test these rules in P10-T8.

## Interaction and recovery

- Desktop: coordinated conversation, day itinerary, and a usable map. Tablet: adapt the panels to available space. Mobile: Guide / Plan / Map tabs retain the same trip/day and unsent input. Follow [ui-design.md](ui-design.md).
- Keep simple manual actions available: add a place, adjust a time, reorder, or remove a stop. A manual fallback must work when AI is unavailable or its quota is exhausted.
- Distinguish unsaved preview, saving, saved, and failed states. Show which changes will be lost before discarding a preview. Define preview recovery/expiry before promising resume after refresh; the current chat history is tab-local.
- For an existing itinerary, preview only the proposed additions/removals/changes and preserve unrelated stops. Changing a candidate invalidates the old confirmation target. Stale or expired proposals require a fresh preview.
- Use the server's recorded application result after an ambiguous network failure. Repeated confirmation must not create duplicate trips or stops. Confirmation must refer to exact validated operations, never a regenerated response.
- Pending new-trip and existing-trip proposal IDs survive refresh in this browser tab's session storage, scoped to the signed-in user. Guide fetches the exact owner-scoped server snapshot and status before offering a recovered confirmation; expired snapshots cannot be applied, and applied snapshots show the saved trip. Discarding a review removes its local recovery target. The conversation, brief, selected places, and previews that have not produced a proposal ID remain tab-local and are lost on refresh. If a proposal creation response was lost before its ID reached the browser, check My Trips for a saved result before preparing another review.

## Delivery and acceptance

The first complete journey is: describe one destination and date range, select verified places without favorites, review a day schedule with real route information, confirm, and see the saved trip on the dashboard. Build the supporting tasks across Phases 8–10 as a connected slice; phase numbers do not require shipping disconnected screens.

- Phase 8: finish proposal safety and verification; define the preview/context model, responsive workspace, and automatic destination/day setup.
- Phase 9: connect bounded discovery/routing tools, direct place selection, and exact confirmation for new trips and existing-trip edits through shared services.
- Phase 10: preserve commitments, check route feasibility, support contextual changes, and connect dashboard selection and resumption.
- Phase 11: complete product-wide accessibility, recovery, regression, and deployment checks.

Acceptance scenarios must include a new user with zero saved places, correction of extracted dates, a fixed commitment that survives regeneration, conflicting travel times, AI/provider failure with manual recovery, an expired/stale proposal, double confirmation, cross-user denial, and destination-local dashboard rollover. Verify the complete journey on mobile and desktop with a configured live provider as well as focused automated tests.

Current gap: basic chat works; the existing-trip proposal generator still requires saved favorites. Explore and Saved Places can add a verified place directly to an existing trip day without saving it first. New-trip AI Guide can verify the city and days, use one model-requested, backend-executed discovery call to find nearby places without favorites, preview one AI-scheduled day with a Mapbox walking route where available, and confirm an exact expiring proposal to create the trip and all its days with accepted stops on that day. The new database path passed local tests and is deployed to the hosted project, but signed-in live provider/UI smoke testing remains open. The dashboard selects an owned trip by destination-local date, shows its real day stops/map/route, and offers a trip switcher and Guide link. Editable multi-day previews and atomic confirmation passed local verification; the additive migration still needs hosted rollout. Commitment preservation, travel-time feasibility, and live dashboard verification remain unfinished.

The unsaved Guide brief can now be corrected and followed by a verified city/timezone and inclusive-day preview. These Guide-preview days are not yet persisted. As a manual fallback, My Trips now verifies the selected city and creates the trip and all inclusive days together on confirmation; its new-trip form no longer requires typed timezone or individually added days. The original trip endpoint and existing-trip edit form remain available for compatibility.
