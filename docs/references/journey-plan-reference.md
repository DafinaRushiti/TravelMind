# Visual Plan and active journey reference

Recorded from four user-provided screenshots on 2026-09-28. This is a design assessment, not an implemented feature or a replacement for the approved workflow documentation.

The original attachments are visible in the conversation but were not available as local image files. This document records their content; the original image files still need to be added to this directory.

## Screenshot inventory

1. Current TravelMind "Your journey" panel: numbered stop chips, completion count, current arrival state, Explain this place, Mark visited, Walking directions, and Stop options.
2. Mobile trip overview: trip cover and dates, Overview/day tabs, optional lodging, one card per day with distance, stop count, and a horizontal strip of small place photos.
3. Selected-day timeline: numbered place thumbnails, visit times, duration/category badges, and travel distance/time between stops, with a directions action.
4. Place duration bottom sheet: selected stop, duration and exact-time controls, start/end times, and duration presets.

## Proposed TravelMind adaptation

- Start/Resume Journey opens the selected trip/day in Plan and preserves the existing journey state and progress.
- Plan shows an overview and a selected-day timeline. Each stop has a small photo, name, number, visit time, duration, and journey status.
- A compact Your journey summary shows completion and the active stop. Detailed stop actions live in the selected-place sheet rather than repeating the whole itinerary in another panel.
- Selecting a stop opens a mobile bottom sheet or desktop side panel with its details, timing controls, directions, and journey actions appropriate to its actual state.
- Tell me more opens contextual AI guidance for the selected stop; browsing a stop must not advance the active journey or mark arrival.
- Latest approved layout (2026-09-29): desktop keeps Guide beside Plan or Map. Mobile uses the existing Guide/Plan/Map navigation; do not add a second List/Map switch. Retain day, selected stop, progress, and unsaved edits.
- Use provider-calculated walking legs and existing hotel/return-route behavior. Do not reproduce driving/public-transport badges without corresponding supported routing.
- Preserve manual editing, fixed-stop protections, sourced explanations, photo attribution, explicit AI-change review, and confirmation.
- Existing travel photos may be destination inspiration rather than exact venue photos; retain that distinction and provide neutral fallbacks.

## Fit and implementation boundary

The existing workspace mounts the saved-trip editor in Plan and the journey component in Guide. The backend already has saved itinerary times/durations, walking-route legs, journey progress, and sourced place explanations. This direction mainly reorganizes frontend presentation and entry behavior; changing the destination URL alone would not move the journey controls into Plan.

AI route optimization is separate work from showing the existing route. This reference does not imply that an Optimize Route action, social importing, collaboration, or additional transport modes are implemented.


## Latest approved implementation refinement

User clarification: small 48px thumbnails in each stop header, especially on phones. Tapping opens compact actions with an accessible trash icon and collapsed reorder controls. Remove the duplicate Plan journey card; retain a completion count. Completion closes the stop and opens the next. Explain this place opens AI Guide with that selected stop as persistent follow-up context, rather than showing explanation text in Plan. Existing timing editing remains available. This supersedes the earlier selected-place-sheet proposal in this reference.
