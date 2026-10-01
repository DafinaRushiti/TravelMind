# AI-guided trip planning

Approved product direction, 2026-09-24. This document defines the target user journey; implementation status lives in [phases.md](phases.md). It supersedes the manual-first journey in earlier mockups and the historical brief. It does not declare new API contracts or database tables implemented.

## Approved redesign: one trip workspace

The user selected the unified workspace direction on 2026-09-25. Deliver it incrementally using existing services, proposal confirmation, and manual editing. The redesign does not delete trips, favorites, routes, fixed commitments, or recovery behavior.

Optional starting or staying place (P12-T13): Guide may ask for a starting point or where the traveler is staying, but planning must work when they skip it. Resolve a hotel or address to a provider-verified coordinate and let the traveler confirm the match. A confirmed origin is the first waypoint for each applicable day's route. Every map of that day shows the same start marker at the confirmed origin and finish flag at the final planned stop; maps without an origin keep ordinary stop markers. Only display origin-inclusive distances after Mapbox calculates that route. Returning to a stay is a separate choice. A saved origin must be owner-scoped and editable; changing it invalidates previous route review.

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

Planning and active journey are states of one workspace with Guide / Plan / Map views, not independent AI or place-guide pages. The implementation stores owner-scoped progress for a selected day: Start Journey, manual arrival confirmation, Visited / Skip / Next stop, and refresh/resume. Guide resolves place references against that day's itinerary and offers an explanation with source links and Listen after arrival. Missing source matches are stated plainly. The migrations and signed-in local mobile/desktop journey were verified on 2026-09-26; the hosted database also has the journey migrations. GPS, turn-by-turn navigation, collaboration, and bookings are not implied.

Home and My Trips provide Start Journey entry points for a saved trip. Home uses its selected day when it has stops; My Trips selects the first day with stops. Opening either entry starts progress once the owned itinerary loads, or resumes existing progress. A day without stops directs the traveler to Plan. Arrival still requires a separate manual confirmation.

Acceptance criteria for the redesign:

- Offer two Guide planning styles. **Choose with me** asks for missing destination and exact dates, then offers two or three compact verified place cards at a time. **Plan for me** asks for the same required details and drafts days using verified places without requiring map browsing. Both share the same Guide / Plan / Map draft and exact confirmation.
- Treat the automatic style as an agent workflow: the model may request only allowlisted planning tools; Express validates and executes them through existing destination, place, schedule, and route services. A model response alone never writes a trip. Conversational corrections should revise the shared draft, and saving requires an exact reviewed proposal.

- Dates, preferences, verified place choices, and confirmation are available within the conversation flow. Manual correction remains available.
- Derive the next action from actual state: describe, verify destination, choose places, plan days, review, confirm; later start journey, confirm arrival, and continue.
- Explain recommendations only from available preferences, verified place metadata, and calculated routes. Do not invent a reason, source, opening hour, or distance.
- Guide, Plan, and Map share a single draft/selection. Switching views must preserve selections, unsent input, and pending exact review; existing refresh limitations still apply.
- Verify both new-user planning and existing-trip manual actions before retiring old UI. Keep loading, failure, quota, stale/expired review, and uncertain-save recovery usable.

Current two-mode planner: Guide renders user replies on the right and assistant prompts on the left. Choose with me pages verified places in compact groups of three. Guide stays beside the selected Plan or Map on desktop and becomes one of three switchable views on smaller screens; its composer remains at the bottom of the bounded conversation. The Plan view holds detailed brief and one-day-at-a-time itinerary editing, while Map shows the selected route. Plan for me asks for destination, exact dates, and preferences; after the city is verified, the backend lets the model select only IDs returned by allowlisted Geoapify discovery, and existing AI day previews schedule those choices. A reported fixed plan needs a date, local time, duration, and verified place; the automatic draft keeps it on that day at the exact time and duration. Clear trip-wide corrections return to the brief; day-number, ordinal-day, and ISO-date references target the corresponding drafted day. Food or shopping requests can rebuild one requested day from verified places while leaving other days and fixed stops intact. A request such as ?five places for each day? rebuilds the whole unsaved preview with that target, keeps existing stops on their days, re-verifies discovered places, and reviews the new times and routes before saving. The exact proposal is prepared automatically, but explicit confirmation remains required before creating the trip. Signed-in mobile and desktop journeys covered fixed stops, a two-day food/shopping change, day-preview retry, and replacement failure recovery with live providers.

Conversational correction: destination search starts from the brief automatically; a unique exact match is verified when dates are available, while ambiguous matches offer up to three choices. Guide shows ordinary question/answer bubbles and compact destination status. Manual brief and place-management controls are collapsed, leaving the itinerary visible. Impossible dates require clarification, and an upcoming start date without a year and a stated duration produce an inclusive sightseeing range for review; an unclear departure or number of nights can be corrected in conversation. Selection and scheduling each allow one bounded repair of invalid model output using short verified references. Day-number/date requests can target a drafted day for revision. A “replace” or “swap” request can replace one flexible stop on that day using a verified candidate and a new validated schedule. Fixed stops cannot be replaced through this action; changing a reported fixed commitment requires explicit correction of the trip brief.

Implemented planning flow: Send in new-trip planning mode extracts or updates the brief. Once a city is verified and no brief question remains, the composer switches to place questions through the existing chat/discovery endpoint. Update trip details switches it back to brief correction; changed dates or destination invalidate the earlier verified preview and require verification again. Brief interests and pace initialize the day planner, and changing them clears earlier day drafts. The Revise day plan mode sends natural-language changes to the existing validated preview endpoint, retaining the selected constraints and verified place IDs. Changes appear in Guide and update the shared unsaved plan; exact confirmation remains separate. Place cards explain a match only when Geoapify category data supports the selected interest, otherwise they state verified destination and category. The schedule shows selected pace, time window, and the Mapbox route only when calculated. General-question mode preserves ordinary chat. The selected saved trip's manual editor is mounted in Plan; its route is in Map. The local active-journey slice remains subject to final verification.

## Primary journey

Saved-trip additions: an “add a food stop” or similar request in Guide searches nearby Geoapify places and shows up to three compact choices. The user selects a verified place before it is added to the selected day. Place identity and location are verified; menus, opening hours, and photo identity are not. Review the new stop's time and route in Plan. Existing saved-day AI revision still changes only the order, times, durations, or removal of existing mapped stops, and requires exact preview and confirmation. Saved-day change requests now start in Guide chat; the itinerary panel contains the review and confirmation.
The saved-trip Guide now pages through the verified results three at a time, keeps remaining choices after an addition, and accepts repeated addition requests. Direct place addition has no four-stop restriction; its database endpoint can add a fifth stop and more. The right Guide panel shows the selected day's itinerary and exact proposal review. Saved-day move/shorten requests and saved-place day-plan suggestions start from chat; the old separate request forms are removed from that panel. Exact saved-day changes still require confirmation. The older saved-day revision endpoint accepts one to five mapped stops after the local and hosted migration, with newly added flexible stops receiving proposed times before confirmation. A newly added stop has no assigned visit time until reviewed in Plan.

Active journey shows the selected day's progress, current and next stops, a route action, manual arrival, sourced place explanation, and Listen when speech is available. Listen automatically prefers a known female English browser voice when available. The actual voices and sound quality depend on the browser and device. The route action opens the same selected day's Map view.

Guide treats nearby saved-trip place cards as a temporary choice task. The traveler can add several places, say they are done, or tap **Done choosing**; completion removes the old cards and points to the selected day's next action. A question about the next step uses the selected trip and journey state instead of a generic AI reply. When Start Journey succeeds, earlier planning messages collapse above the journey card and subsequent chat stays below it. The composer remains available throughout.

During an active journey, a traveler can report fatigue, a closure, or less remaining time in the same Guide composer. The backend treats these as traveler reports, locks completed and fixed stops, and proposes changes to the remaining mapped stops only. Guide shows the exact remaining stops, removals, and available Mapbox walking route before confirmation. A new venue still requires verified discovery and selection. A later journey-progress change makes a pending proposal stale rather than silently applying an outdated plan.

At an arrived stop, a short explanation is followed by optional deeper questions, at most two source-backed visible details to look for, sources, and Listen. If the matched article does not support a physical feature or exact history, the guide leaves that detail out and shows verified place metadata instead. Previous answers remain visible for the mounted session; their text is not yet persisted across a full reload.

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


## Flexible daily stops and walking preferences

Automatic planning aims for eight stops per day when no count is stated: breakfast and dinner, one coffee stop, and up to five sights. This is a target, not a guaranteed count. AI can choose fewer based on available verified places and pace; after Mapbox routing, default days can be revised to remove flexible sights while preserving food/coffee and fixed commitments. When an initial day is short, the client may try unused verified non-meal places from the same discovery pool. It accepts an added set only after an exact day preview fits the time window and a Mapbox route stays within that day's selected walking limit; failed additions leave the original verified day intact. This applies to all walking-budget choices and does not impose a minimum walking distance. The automatic draft keeps the selected pace, then tries to balance uneven finished days by moving flexible non-meal stops only when both revised schedules and walking routes fit the selected limit. Fixed and specifically required places remain on their original days; if a safe move cannot be verified, the draft stays unchanged and Guide explains why. Explicit daily counts override eight and are never silently reduced. The five-stop daily and twenty-stop trip caps are removed from new-trip planning, editing, confirmation, and saved-day revision. Time windows, minimum visit durations, verified places, walking limits, ownership and explicit confirmation remain enforced. The optional walking question offers Less walking (2.5 km), Balanced (4 km default), and More walking (6 km); users can give a numerical walking budget in chat or the trip brief. Distances cover between-stop walking and do not measure movement inside venues. Missing routes are labelled unverified, never treated as proof a day is walkable.

## Reviewed origins in new-trip planning

A verified destination exposes an optional hotel/starting-point control in Guide. The traveler can also say "my hotel is ...", "I'm staying at ..." or "start from ..."; the place still requires an explicit provider-match confirmation. Initial descriptions can retain that request until the destination is verified. Search never saves a location by itself, and skipping preserves stop-only planning.

Changing a draft origin keeps its existing stops, times and fixed commitments. Geometry, walking review and pending confirmation are invalidated; the read-only review endpoint recalculates real walking before another automatic final review. Automatic place selection and scheduling receive the reviewed starting-place context. The final confirmation names the exact hotel/address and return choice. After refresh, proposal recovery displays those same choices before confirmation.

The separate unchecked return-walk option ends the route back at the origin only when selected. Maps show a start marker and a finish flag at the last planned stop otherwise. A selected return uses a combined start/finish marker at the shared coordinate and numbered visit markers. Starting places are optional route waypoints rather than sightseeing visits; they do not affect the requested number of daily stops. Journey arrival/visited actions continue to track itinerary visits; the return walk is part of the route overview.

### Guide clarity follow-up

Help requests explain planning, choosing places, exact review/save and journey stages without extracting a trip brief. Choose with me presents day buttons after destination verification; its former repeated selected-day question is replaced by those controls. The selected-day card states that chosen places are not scheduled or saved and opens Plan for scheduling. An infeasible day gives concise recovery choices; selected places are retained. Full saved-day mixed-category proposals and contextual approval of previous suggestions remain pending.


### Saved-day mixed additions preview

For a selected saved day outside an active journey, a mixed request such as �one caf�, two sights, breakfast and dinner� now prepares a verified planning preview without requiring favorites. Existing timed visits remain fixed; requested times and real walking gaps must fit. The preview is labelled Not saved and can be discarded. Persisted confirmation and references such as �add those� remain unfinished for this preview flow; the older favorites-based proposal and manual additions retain their existing behavior.

### Saved-trip mixed-day confirmation (current implementation)

For a selected saved day, a request such as �one cafe, two sights, breakfast and dinner� prepares verified additions without favorites. Naming two or more trip days prepares one review covering each day. Existing timed visits stay fixed; untimed visits receive suggested times. Mapbox checks walking before review. The traveler may discard the proposal, use the confirmation button, or say �yes, add them� to apply it. Saving all included days is atomic and revision checked. The linked hosted migration awaits explicit deployment approval; local Supabase and live provider checks passed.

Choose with me allocates a manageable share of unplanned selected places to the active day when several trip days remain. Other selected places remain for later days. This avoids sending all 14 choices to one relaxed day.


## Approved visual Plan refinement - 2026-09-28

Phase 13 incrementally moves the saved-trip journey into Plan; see [reference](references/journey-plan-reference.md). Start/Resume opens Plan with the relevant trip/day and existing progress. Explain this place opens Guide. This supersedes earlier Guide-first saved-journey entry descriptions; current new-trip planning stays available. Photo timelines, selected-place sheets, and map coordination are separate tracked increments.


Phase 13 latest approved saved-trip journey: Plan uses expandable inline stop cards with 48px thumbnails, a compact completion summary, and no duplicate journey panel. The active stop opens automatically; Mark visited/Skip saves completion and opens the next stop, with advancement-only recovery after a partial failure. Completed stops can be reopened. Explain this place switches to Guide with the selected stop context retained for follow-up questions; asking never confirms arrival. Existing manual edits, photo/source attribution, route services and review/confirmation remain. These instructions supersede earlier separate-card/sheet and in-card-explanation wording.

Guide panel follow-up: journey progress and arrival/visit/skip/directions controls are exclusive to Plan. Guide keeps selected-place conversation, sources, follow-up questions, and audio; no duplicate Your journey panel is shown.


### Guide question scope and workspace - 2026-09-29
General city and trip questions can be asked before starting a journey or confirming arrival. Route explicit named-stop questions and selected-place follow-ups to sourced place guidance; answer general questions in ordinary chat. Use the existing Guide/Plan/Map navigation, keeping Guide beside Plan or Map on desktop. Browsing overview days or map markers must preserve journey progress and unsaved day edits.

### Compact confirmation recovery (P14-T7)

The tab retains only owner-keyed proposal IDs and optional trip/day references in sessionStorage. On refresh, recovery checks the existing authenticated proposal endpoint before offering any confirmation. Pending reviews show a compact trip/date/day/stop summary and Review plan; exact stops, retained visits, removals, fixed-plan flags and available route warnings sit under collapsible day reviews in a bounded scroll area. Existing-trip summaries use the authenticated trip read; failure to load that trip prevents confirmation. Saved-day additions use the existing day-proposal status/apply endpoints, alongside new-trip, legacy itinerary and revision recovery.

Already-applied proposals offer Open trip in Plan, preserving the affected day for additions/revisions, without another apply. Expired/unavailable snapshots cannot confirm. An uncertain save requires a successful status recheck before retry, dismissal or another Guide chat action. Dismiss forgets only the current user's local reminder; it never deletes a saved trip or applies/discards server operations. Exact-ID cleanup prevents a late acknowledgement from erasing a newer reminder. Fresh live proposals do not produce a duplicate recovery panel; their reminder becomes visible only on a later workspace mount/refresh. Storage-disabled/private tabs may not retain reminders. New recovery text remains subject to P14-T10 localization, and live/hosted evidence remains T8/T13.
