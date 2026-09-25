# AI-guided trip planning

Approved product direction, 2026-09-24. This document defines the target user journey; implementation status lives in [phases.md](phases.md). It supersedes the manual-first journey in earlier mockups and the historical brief. It does not declare new API contracts or database tables implemented.

## Approved redesign: one trip workspace

The user selected the unified workspace direction on 2026-09-25. Deliver it incrementally using existing services, proposal confirmation, and manual editing. The redesign does not delete trips, favorites, routes, fixed commitments, or recovery behavior.

| Existing capability | Target location and preservation rule |
| --- | --- |
| Dashboard selection and trip switching | Home: resume the relevant owned trip; retain destination-local selection rules |
| AI Guide, trip brief, discovery, proposals | Trip workspace / Guide: conversational choices, exact review, explicit confirmation |
| Trip details and manual itinerary editing | Same workspace / Plan: preserve add, edit, move, reorder, remove, fixed stops, and AI-independent editing |
| Place markers and walking routes | Same workspace / Map: retain selected trip/day/place and real route data |
| My Trips and manual trip creation | My Trips: library and manual fallback, opening the same workspace |
| Explore and Saved Places | Explore / Saved tabs: preserve search, filters, attribution, saving, removal, and direct Add to trip |
| Profile and preferences | Settings: retain account and preference controls |

Home, My Trips, Explore, and Settings are the target main navigation. Landing and authentication remain public entry screens. Existing URLs remain available during migration; do not remove a route before its behavior is available in the replacement.

Planning and active journey are states of one workspace with Guide / Plan / Map views, not independent AI or place-guide pages. Start Journey will open the selected day's route and progress. Arrival requires explicit confirmation before the guide claims the user is at a stop. Visited / Skip / Next stop and resumption require persisted, owner-scoped journey state; these are not implemented yet. A sourced place explanation and Listen control belong inside Guide. GPS, turn-by-turn navigation, collaboration, and bookings are not implied.

Acceptance criteria for the redesign:

- Offer two Guide planning styles. **Choose with me** asks for missing destination and exact dates, then offers two or three compact verified place cards at a time. **Plan for me** asks for the same required details and drafts days using verified places without requiring map browsing. Both share the same Guide / Plan / Map draft and exact confirmation.
- Treat the automatic style as an agent workflow: the model may request only allowlisted planning tools; Express validates and executes them through existing destination, place, schedule, and route services. A model response alone never writes a trip. Conversational corrections should revise the shared draft, and saving requires an exact reviewed proposal.

- Dates, preferences, verified place choices, and confirmation are available within the conversation flow. Manual correction remains available.
- Derive the next action from actual state: describe, verify destination, choose places, plan days, review, confirm; later start journey, confirm arrival, and continue.
- Explain recommendations only from available preferences, verified place metadata, and calculated routes. Do not invent a reason, source, opening hour, or distance.
- Guide, Plan, and Map share a single draft/selection. Switching views must preserve selections, unsent input, and pending exact review; existing refresh limitations still apply.
- Verify both new-user planning and existing-trip manual actions before retiring old UI. Keep loading, failure, quota, stale/expired review, and uncertain-save recovery usable.

Current two-mode slice: Guide renders user replies on the right and assistant prompts on the left. Choose with me pages verified places in compact groups of three. Guide stays beside the selected Plan or Map on desktop and becomes one of three switchable views on smaller screens; its composer remains at the bottom of the bounded conversation. The Plan view holds detailed brief and one-day-at-a-time itinerary editing, while Map shows the selected route. Plan for me asks for destination, exact dates, and preferences; after the city is verified, the backend lets the model select only IDs returned by allowlisted Geoapify discovery, and existing AI day previews schedule those choices. The selected day can be revised through the existing validated preview endpoint. The exact proposal is prepared automatically, but explicit confirmation remains required before creating the trip. Fixed plans, adding a new candidate by chat, and automatic handling of every conversational follow-up remain under P12-T11.

Conversational correction: destination search starts from the brief automatically; a unique exact match is verified when dates are available, while ambiguous matches offer up to three choices. Guide shows ordinary question/answer bubbles and compact destination status. Manual brief and place-management controls are collapsed, leaving the itinerary visible. Impossible dates require clarification, and arrival plus stated duration proposes a range for explicit acceptance before planning. Selection and scheduling each allow one bounded repair of invalid model output using short verified references. Day-number/date requests can target a drafted day for revision. A “replace” or “swap” request in Revise day plan can replace one flexible stop on that drafted day using a verified candidate and a new validated schedule; fixed-stop replacement, automatic fixed commitments, and cross-day target resolution remain P12-T11 work.

Implemented planning flow: Send in new-trip planning mode extracts or updates the brief. Once a city is verified and no brief question remains, the composer switches to place questions through the existing chat/discovery endpoint. Update trip details switches it back to brief correction; changed dates or destination invalidate the earlier verified preview and require verification again. Brief interests and pace initialize the day planner, and changing them clears earlier day drafts. The Revise day plan mode sends natural-language changes to the existing validated preview endpoint, retaining the selected constraints and verified place IDs. Changes appear in Guide and update the shared unsaved plan; exact confirmation remains separate. Place cards explain a match only when Geoapify category data supports the selected interest, otherwise they state verified destination and category. The schedule shows selected pace, time window, and the Mapbox route only when calculated. General-question mode preserves ordinary chat. Plan retains the detailed itinerary editor and Map retains the selected day route. Active journey, saved-trip workspace consolidation, navigation changes, and audio remain separate delivery work.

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

The existing-trip saved-place proposal generator still requires favorites, although manual direct addition does not. AI Guide supports verified place discovery, editable multi-day previews, resolved user-reported fixed stops, Mapbox walking checks, and atomic confirmation. If AI returns an invalid day plan, the user can build an editable manual day draft from selected verified places; final review re-verifies the places, schedule, route, and walking limits before saving. The multi-day and fixed-stop migrations are deployed to hosted TravelMind. The complete new-trip browser journey passed at mobile and desktop widths with local Supabase and live providers on 2026-09-25, including this AI-failure recovery path. Opening hours and bookings remain unverified. The dashboard selects an owned trip by destination-local date and shows real stops, map, route, switcher, and Guide link.

The unsaved Guide brief can now be corrected and followed by a verified city/timezone and inclusive-day preview. These Guide-preview days are not yet persisted. As a manual fallback, My Trips now verifies the selected city and creates the trip and all inclusive days together on confirmation; its new-trip form no longer requires typed timezone or individually added days. The original trip endpoint and existing-trip edit form remain available for compatibility.
