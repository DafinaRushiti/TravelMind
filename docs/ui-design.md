# TravelMind UI design reference

Use the [mockup index](references/ui-mockups/README.md) when implementing or changing a screen. It links to the ten desktop mockups. They establish the visual language; every page must also work on mobile and tablet. The latest My Trips design is `06-my-trips-v2.png`. For the dashboard, the [original dashboard reference](references/dashboard-reference.png) is the primary guide to composition and visual hierarchy; [mockup 04](references/ui-mockups/04-dashboard.png) guides the TravelMind branding and simplified demo content.

## Selected redesign direction

The shared signed-in shell uses a warm ivory header, sage/teal page background, and a tinted teal sidebar. Active navigation uses deep teal with white text. Keep content cards light for reading and forms; use the surrounding color to distinguish navigation and content without tinting maps or photography.

The reviewed unified-workspace concept supersedes the old mockups for page structure. See [planning-workflow.md](planning-workflow.md#approved-redesign-one-trip-workspace) for the feature-preservation inventory and acceptance criteria. Keep the existing teal/navy identity, pale backgrounds, readable typography, and responsive controls.

Use Home, My Trips, Explore (with Saved), Settings, and one trip workspace. Guide / Plan / Map are coordinated views of the same trip. Planning and journey mode reuse that workspace; the place guide and audio stay in the conversation. Implement real next-action states rather than copying illustrative mockup labels, arrival claims, photographs, distances, or sources. The new navigation, Settings route, and Explore / Saved tabs are in place; saved-trip editor consolidation remains open.

For the first slice, move new-trip choices and exact confirmation into Guide, keep the editable itinerary in Plan, and preserve Map selection. The implemented planning layout uses a bounded conversation with its composer at the bottom; desktop shows Guide beside Plan or Map, while smaller screens switch among the three views without losing the draft. Multi-day editing shows one day at a time. Active journey and Listen passed signed-in local browser checks at mobile and desktop widths.

Guide presents the trip brief as ordinary question/answer bubbles. Destination lookup runs automatically and shows choices only when needed. Keep manual brief and place management inside collapsed controls; show a readable itinerary first in Plan. Final confirmation remains an explicit action after review.

## Screen routing

For saved trips, keep the conversation and compact place choices in Guide. Show three place choices at once with paging and allow another addition from the remaining choices. Move/shorten requests start in chat and return an exact preview; the right panel is the day itinerary and review surface. Plan keeps detailed manual editing. In journey mode, show a compact horizontal stop-progress strip, current stop, next stop, route action, and arrival/guide actions without burying the composer. On narrow screens the progress strip scrolls horizontally.

Treat a group of place cards as an open choice task, with a visible Done action. Close it when the traveler says the choices are enough, so old cards do not linger after the conversation moves on. Once a journey starts, collapse earlier planning messages into an optional history section above the current journey and keep later replies below it; scroll to the latest activity without moving the composer.

Map markers share an in-map place card with a name, attributed photo, and address when available. Reuse provider IDs and the shared photo cache; manual stops without a provider ID show a photo fallback. Retain inspiration labels and photo attribution in the popup.

Settings uses an account summary beside a focused personal-details form, stacked on phones. Show unsaved changes, saved feedback, and recoverable loading/saving errors. Persist only the implemented profile name; trip preferences stay in AI planning. The implemented English/Albanian/German language preference is saved in this browser and is also available in the signed-in header. Do not copy unimplemented notification or account-management controls from the mockup.

Explore uses compact photo-and-text rows beside the desktop map. On phones, default to Results and offer Map switching; avoid an internally scrolling results list. Category controls can scroll horizontally. Saved Places uses grouped search/city filters, consistent photo cards, and Add to trip as the primary action. Retain attribution and the destination-inspiration label; these photos do not verify an exact POI.

My Trips uses landscape destination-inspiration photos with attribution, search, status counts, and a single primary planning/review action per card. The manual create/edit/delete actions remain available. The itinerary page uses numbered stop cards, collapsed date forms, and a sticky desktop map; it remains a separate legacy route until saved-trip editing is consolidated into the shared workspace.

Home uses a welcome header, a featured owned trip and new-trip entry, a day timeline beside its map on wide screens, and saved-place previews. Keep the new-trip card compact on phones and let saved cards scroll within their row. Preserve the destination-local selection rules and trip switcher. Pexels previews retain their destination-inspiration attribution; decorative trip backgrounds do not imply an exact destination photo.

The workspace shell uses the available viewport height, with a compact header and internally scrolling conversation/Plan content. Keep the message field visible on initial load at mobile, tablet, and desktop widths; secondary conversation controls can expand on demand. Verify actual browser geometry, not only component tests, before accepting layout changes.

The new-trip conversation fills the workspace width instead of using a narrow centered card. In desktop Guide view, give the conversation roughly two thirds of the width once the itinerary appears. Plan and Map retain their existing split so detailed editing and routes remain readable; phones and tablets keep a single active view.

Keep the workspace controls in a compact toolbar: Guide / Plan / Map sit on the left, followed by a bounded trip dropdown (256px) and optional day dropdown (176px) on the right at wider widths. On phones the tabs appear first and selectors wrap below. The page heading and repeated planning instructions stay available to assistive technology without occupying a separate banner above the conversation.

The approved [AI-guided workflow](planning-workflow.md) governs interaction and page responsibilities. Earlier mockups remain references for branding, colors, and spacing; they do not require the old save-first/manual-day flow. Combine references 07 and 09 for the connected Guide / Plan / Map workspace; the reviewed unified-workspace concept is the selected structural direction. Keep the map large enough to inspect the selected day's route. Use contextual forms/dialogs for occasional edits rather than permanently displaying every date, move, and remove control. On mobile, Guide / Plan / Map tabs must preserve trip/day selection and preview state.

Creation should resolve the destination and timezone, show dates as days, and lead into planning. Place cards offer Include in preview or Add to trip plus a separate Save for later action. New-trip and change previews need explicit confirmation with clear saved/error states. Dashboard content must eventually follow the real-trip selection rules in the workflow; completing the Phase 2 sample UI did not implement that integration.

| Product area | Reference | Roadmap context |
| --- | --- | --- |
| Public landing | [01 Landing](references/ui-mockups/01-landing-page.png) | Implement when the public entry page is in scope |
| Login and registration | [02 Login](references/ui-mockups/02-login-page.png), [03 Register](references/ui-mockups/03-register-page.png) | Phase 3 authentication |
| App shell and dashboard | [Original dashboard reference](references/dashboard-reference.png) for layout; [04 Dashboard](references/ui-mockups/04-dashboard.png) for TravelMind styling | The dashboard now uses real owned trips, destination-local dates, actual day stops, and a Mapbox route when available. Mockup content is visual guidance, never placeholder user data. |
| Place discovery | [05 Explore](references/ui-mockups/05-explore.png) | Phase 5 search and maps |
| Trip list and itinerary | [06 My Trips](references/ui-mockups/06-my-trips-v2.png), [07 Trip Details](references/ui-mockups/07-trip-details.png) | Phase 4 trips; Phase 6 real routes |
| Favorites | [08 Saved Places](references/ui-mockups/08-saved-places.png) | Phase 5 saved places |
| Travel assistant | [09 AI Guide](references/ui-mockups/09-ai-guide.png) | Phases 7–10 |
| Profile and preferences | [10 Profile / Settings](references/ui-mockups/10-profile-settings.png) | Phase 3 profile; later preference behavior |

## Design continuity

- Carry the same mountain-and-sun TravelMind identity, navy text, teal primary actions, pale blue-gray page background, white cards, subtle borders, and restrained corner radii across screens.
- On the dashboard, retain the original reference's destination hero, dominant map, recommendation cards, and compact right-side plan and AI panels. Omit unsupported claims or controls until their related phase is implemented.
- Reuse a consistent app shell: sidebar navigation, active-page treatment, search header, spacing, and typography. Build shared components for repeated controls and cards. Adapt the layouts for smaller screens instead of treating the desktop images as fixed pixel specifications.
- On desktop, keep the sidebar anchored to the viewport while dashboard content scrolls normally. On mobile, use a fixed drawer. If the viewport is too short for every navigation item, allow the sidebar's navigation area to scroll so nothing becomes inaccessible.
- Keep the map visually central where the screen calls for it. Keep manual actions visible alongside AI suggestions. A proposed AI change must remain a preview until the user confirms it.
- Match the mockups' hierarchy and interaction intent, but use accessible text, focus states, responsive behavior, and clear loading, empty, and error states. The images do not show every state.
- Treat names, dates, photos, places, route lines, distances, times, profiles, and conversation text in the mockups as illustrative. Label mock data in unfinished screens. Use real provider results and backend behavior only when their roadmap tasks are implemented.
- Build the UI from React components. Keep product photos as separate licensed assets; create the logo, icons, and sidebar contour pattern as crisp SVG or CSS assets. Do not crop interface pieces out of a mockup PNG. For the real map, follow the map and routing architecture rather than reproducing the illustrated map as an image.
- Use the client’s shadcn/ui primitives for suitable controls (buttons, inputs, dialogs, and similar elements) as they are needed. `client/components.json` points the CLI at the client workspace; shared primitives live in `client/src/components/ui/`. Match TravelMind’s teal/navy tokens, spacing, and mockup hierarchy instead of adopting a generic preset wholesale.

## Responsive behavior

- Build each screen for narrow phones, tablets, and desktops as it is implemented. Do not leave mobile support for the final polish phase. The desktop mockups are references, not fixed-width screenshots to reproduce at smaller sizes.
- On narrow screens, turn the sidebar into an accessible menu, stack multi-column cards and panels, and keep the primary action easy to reach. Let long day tabs or filter rows scroll within their own area when needed; the page itself must not scroll sideways.
- For map-heavy screens, give the map usable space and a clear way to switch between map and results or itinerary content. Do not shrink the desktop map and side panels until text and controls become unusable.
- Keep forms, selection controls, AI previews, and confirmation actions usable with touch and keyboard. Preserve readable text, visible focus, and adequate tap targets at every size.
- Check representative widths around 320–390 px, 768 px, and 1280–1440 px, plus intermediate widths. Verify navigation, search, forms, cards, maps, and dialogs without clipping or horizontal page overflow. Phase 11 is a final cross-page review, not the first responsive pass.

## Working with a mockup

Before a UI task, open its mockup and this guide. Compare the completed screen against its reference for hierarchy, colors, spacing, active navigation, and visible actions. Record intentional differences when a mockup conflicts with accessible behavior, verified data, or the phased feature scope. The mockups guide appearance; `docs/phases.md`, `docs/architecture.md`, and `docs/engineering-rules.md` govern implementation and completion.

## UI refinement, 2026-09-27
Use a warm ivory canvas, restrained sage surfaces, dark teal actions, and white content cards. The public root introduces the product; authentication has password visibility, recovery, and confirmation resend. Home/My Trips use a state-aware primary action with secondary card actions in an overflow menu. All saved-trip entry links converge on the workspace; legacy trip URLs redirect to Plan while retaining the selected day.
Guide stays focused before a brief exists. Plan uses expandable stops, day options, and real walking legs where available; editing remains accessible. Itinerary map markers match stop numbers while discovery uses ordinary markers. Explore has a compact toolbar and friendly categories. Saved Places searches the loaded complete collection (bounded to 100 provider pages).
Journey keeps the current-stop photo visible at a bounded height, with attribution/inspiration labels. Explanation follow-ups remain visible for the mounted journey session; they are not durable chat history. Listen retains the selected female-voice preference and supports pause/resume where browser speech is available. The guide never treats travel inspiration imagery as historical evidence.
When an explanation appears, show its photo beside the newest answer so the reader can see both in the conversation. Keep one visible instance of the current photo. Changing the selected day retains Guide, Plan, or Map, and clears a stale Start Journey URL action. The Guide composer sends with Enter and inserts a line break with Shift+Enter.

The active journey uses the same composer for fatigue, reported closures, and reduced-time requests. Show a compact exact proposal in the conversation, including removed stops and the remaining planned walking route; preserve completed and fixed stops until the user confirms. At an arrived stop, lead with a brief sourced explanation and show only source-backed visible features under “What to notice.” Keep a deeper answer, contextual questions, sources, and Listen nearby. An obscure stop may have no historical explanation; its verified place details and the reason for missing history remain readable.


Phase 13 latest approved saved-trip journey: Plan uses expandable inline stop cards with 48px thumbnails, a compact completion summary, and no duplicate journey panel. The active stop opens automatically; Mark visited/Skip saves completion and opens the next stop, with advancement-only recovery after a partial failure. Completed stops can be reopened. Explain this place switches to Guide with the selected stop context retained for follow-up questions; asking never confirms arrival. Existing manual edits, photo/source attribution, route services and review/confirmation remain. These instructions supersede earlier separate-card/sheet and in-card-explanation wording.

Guide panel follow-up: journey progress and arrival/visit/skip/directions controls are exclusive to Plan. Guide keeps selected-place conversation, sources, follow-up questions, and audio; no duplicate Your journey panel is shown.


### Approved workspace navigation - 2026-09-29
Keep the existing Guide, Plan and Map tabs. On desktop, keep Guide visible beside the selected Plan or Map panel; on smaller screens show the selected tab. Do not add a separate List/Map switch. Preserve day selection, selected place and unsaved editor values while changing views. Keep current map styling.

T6 overview refinement (2026-09-29): compact single-column day rows with day/date/count, real walking summary, four 40px photo thumbnails and a +N remainder. Tap the row to open the day; photo-credit disclosures and route-retry controls stay outside that button. No T7 layout change is part of this refinement.


Saved-day conversation feedback (P14-T4): render clarification questions as assistant turns with compact wrapping optional category choices and typed-answer support. Keep answered questions in history; remove their active controls after continuation or cancellation. Show the exact proposal after conversation turns, label it unsaved until confirmation, and return focus to the composer after a category choice. Finding, saving, acknowledged saved and retry states must not imply earlier success.
