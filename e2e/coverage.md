# Regression coverage

## Current test status - 2026-09-28

The saved-day mixed-plan fixture that was introduced as a failing test now passes 18 browser cases through exact proposal review, conversational approval, retry, and discard. The linked development Supabase migration for saved-plan proposals was applied on 2026-09-28; a dry run then found no pending migrations. Real OpenRouter brief checks passed 5/5 and the two-day saved proposal passed with real OpenRouter, Geoapify, and Mapbox. A separate live Tokyo guided-day check reached a feasible route after invalid AI scheduling output was recovered, so valid model scheduling is still an evaluation gap. The latest complete regression report on disk is from 2026-09-27 and predates the current expanded runner; its green result must not be treated as a fresh full-suite run. The current runner has two Jest workspaces plus ten browser fixture steps. Hosted signed-in smoke, full journey interruption, physical-device location, and remaining localization are still open. See P12-T19, P12-T16, P12-T20, and P11-T8 in docs/phases.md.

`npm run test:regression` runs both complete Jest workspaces and ten Playwright browser fixture steps. Jest checks real business code with mocked dependencies; browser fixtures check the real React UI with mocked HTTP/auth/provider responses. Passing a browser fixture does not prove AI interpretation, Supabase RLS, or live source accuracy.

## Test-first saved-day planning regressions

`node e2e/saved-day-mixed-plan.cjs` runs 14 conversation scenarios (18 browser cases) from `saved-day-mixed-cases.cjs`: original spelling mistakes, clean wording, punctuation, explicit additions, coffee/dinner times, another selected day, larger/smaller counts, an existing fixed stop, two confirmation follow-ups, cancellation and provider retry. The two core requests run at 360/768/1440 px; the remaining scenarios run at 1440 px. They require a scheduled proposal with the requested categories, verified fixture identities, and explicit confirmation before any writes. Favorites are empty.

These cases were written as failing regression tests before P12-T19 implementation. The current fixture run passes all 18 cases through proposal review and explicit confirmation. Reports are saved under e2e/.artifacts/saved-day-mixed-plan-report.json. This is mocked browser coverage, so live model interpretation and persisted database state have separate checks.

The proposal response is a controlled UI fixture for the existing proposal API. It tests client routing, state and review, not live model interpretation or backend mixed-plan generation. Backend service and local real-token database tests separately check fixed-stop preservation and atomic save; the fixture alone cannot prove live AI interpretation or hosted persistence.

Additional real service tests cover malformed/duplicate/missing/out-of-range day selections, chronological ordering, rounding fractional walking minutes, preserving fixed coffee time, missing/excess route legs, selecting the correct hotel leg, input immutability and midnight return conflicts.

| Area | Automated checks | Separate verification still needed |
| --- | --- | --- |
| Planning | Planning-context, automatic planning and day-preview Jest tests; workspace-conversation; planning-review checks three dates, 21 fixture stops, preferences/count transport and 15:00 coffee in the confirmation snapshot | Live Prizren request: three days, seven stops/day, breakfast/dinner and coffee at 15:00; verify final category mix and times |
| Changes | Trip/day replanning and revision route/service/component Jest tests | Live conversational paraphrases and compound requests |
| Hotel | Origin service/routes/components; origin-flow at 360/768/1440, hotel confirmation, drawer collapse, retained times, return markers | Full live save/reload; hotel change/removal browser scenarios |
| Confirmation | Proposal and confirmation Jest tests; explicit-save fixtures; planning-review checks a larger final distance requires new acceptance | Real database snapshot matches persisted stops, distances and hotel after refresh |
| Journey | Journey route/component tests; visible visited button in ui-refinement | Run existing journey-flow and journey-adaptation with local Supabase and live providers for progress, skip, resume and remaining-trip revision |
| Information | Place-guide matching/fallback service tests; explanation and follow-up UI fixture | Live venue/tourism retrieval relevance; factual content must be manually checked against sources |
| Failures | Provider/AI validation tests; directions-recovery checks denied permission, approximate device position, HTTP failure and successful retry | Real-device location, provider outages, interrupted browser/network sessions |
| Access/layout | Ownership/auth route tests; browser fixtures at mobile/tablet/desktop widths | Separate local database RLS suite; hosted smoke and real-device layout |

## AI interpretation evaluation

`guide-clarity.cjs` reproduces help requests, a question about which trip day is meant, visible day selection, verified place selection, scheduling recovery and retention of selected places at 360/768/1440 px. Tests were added and observed failing before the fixes. The backend route test separately verifies actual walking-time fitting and concise recovery for an infeasible time window. Saved-day compound additions, conversational approval of suggested places, and live invalid-output selection recovery remain open; this fixture does not claim to cover them.

The mocked tests cannot establish that the model understands arbitrary language. Keep these representative live cases in the release checklist and record the actual extracted brief, selected categories, times and route outcome:

1. "Berlin for 3 days from 29 September, five places a day": infer the upcoming year/range, retain five/day.
2. "Prizren from 29 September to 1 October 2026, seven stops a day: breakfast, dinner and coffee at 3": retain three dates, seven/day, meal mix and 15:00 coffee.
3. "Less walking please": keep destination/dates and apply walking preference.
4. "Can we have five places each day instead?": revise the whole trip, preserve required commitments.
5. "Move coffee to 16:00 and replace the museum": handle both instructions or explain what remains unresolved.
6. "That's enough": dismiss active place choices without removing chosen stops.
7. "I'm tired; shorten the rest": preserve visited/fixed stops and preview remaining changes before applying.

These are evaluation scenarios, not claims of passing live coverage. Use disposable local accounts for live scripts. Never use a mocked AI answer as evidence that a natural-language case passes.

## Live AI date and clarification regressions

Run `npm run test:regression:live-brief` with the local frontend at `http://127.0.0.1:5174` and the configured backend OpenRouter key/model. This command builds the backend, then runs two CJS checks. It makes real paid model calls and is separate from the default fixture suite. Missing credentials or failed assertions fail the command rather than skipping cases.

- `live-brief-regression.cjs`: real planning service/OpenRouter for the original Tirana sentence, month-first wording, explicit year, a December/January range and next year. Every case also checks a clarification and less-walking follow-up preserve the dates.
- `live-brief-browser.cjs`: real React plus real planning service/OpenRouter at 360/768/1440 px. Checks the original range, no repeated date question, an explanation for “what do u mean, i told u”, preserved dates and a 2 km walking preference. Authentication, destination verification and unrelated HTTP responses are fixtures; this is not a live Supabase/place/routing/save test.

Observed before fixes: four of five live date cases failed; all four added focused date regressions failed. After fixes: all five live conversation cases and all three browser sizes passed on 2026-09-27 using the configured OpenRouter model. Reports: `.artifacts/live-brief-report.json` and `.artifacts/live-brief-browser-report.json`. Full Jest milestone: 113 client and 222 server tests passed; both builds passed. That dated milestone predates the saved-day confirmation and follow-up implementation recorded above.

### Current saved-day and guided coverage

The saved-day mixed browser matrix now passes 18 fixture cases through `day-proposals`, including explicit confirmation follow-ups, retry and discard. A real provider script (`e2e/live-saved-day-proposal.cjs`) passed with three existing untimed Pristina stops and five verified additions; the route came from Mapbox. A real-token local Supabase test passed atomic two-day save, existing identity preservation, idempotency and cross-user denial. `guided-day-spread.cjs` passed at 360, 768 and 1440 px with 14 selected Tokyo places spread over five days: the active day sent three places for scheduling. Real Tokyo automatic selection recovered a five-day restaurant/cafe mix after invalid model choices. These checks do not establish hosted application behavior; the linked development migration was deployed on 2026-09-28, and signed-in hosted smoke remains open.


## Real-AI rerun (2026-09-28)
The default regression runner uses mocked provider responses. The explicit live runners call configured OpenRouter; saved-day and guided-day runners also use real Geoapify and Mapbox. On 2026-09-28, live brief cases passed 5/5, live brief browser passed at 360/768/1440 px, and the live two-day saved proposal produced five verified additions per day with feasible Mapbox routes. A new live guided-day CJS used 14 real Tokyo shopping places, sent three to one day, and obtained a feasible 420 m route. OpenRouter returned an invalid schedule twice in that guided-day run; the production provisional-schedule recovery succeeded. This is reported as recovery, not as a valid model schedule. These scripts use fixture auth or synthetic trip state and do not verify hosted writes.

## Language preference coverage (2026-09-28)

The fixture browser check e2e/language-switch.cjs verifies Settings selection, immediate Albanian and German headings, reload persistence, Guide navigation, document language, and no horizontal overflow at 360/768/1440 px. Auth and API responses are mocked. Focused Jest checks prompt translation and preference persistence. A real Geoapify Tokyo shopping read showed English international names for some Japanese results and original-script names for others. The server place-service unit check verifies that both names are preserved when supplied. These checks do not mean every app screen or server response has been localized; P12-T20 remains open.

## Latest real-account and mixed evaluation (2026-09-28)

The real-AI mixed conversation matrix now has 12 cases: 11 pass and one fails because a whole-trip count becomes a per-day count. The new live-account-browser.cjs uses real signed-in local UI, development Supabase auth/database, OpenRouter, Geoapify, and Mapbox. Sign-in and guided Paris review pass; exact automatic Pristina preferences fail because provisional recovery drops breakfast 08:30 and dinner 18:00. The separate account exploration exercised navigation, read-only questions on one approved existing trip, saving a QA trip, persisted visited/skipped progress, and a sourced place explanation. Only the newly created QA trip was deleted. Earlier fixtures do not close these observed defects. P12-T19 remains open; see docs/qa-status.md for defect IDs, scope, and limitations.
## Requested-time recovery verification - 2026-09-28

QA-AI-02 is fixed in new-trip day-preview. A production-handler regression failed before the fix and now preserves breakfast/dinner times during forced invalid-AI recovery and walking fitting. Other tests reject unresolved references, invalid times, wrong categories and duplicate mappings; empty preferences do not request AI interpretation. All 245 server tests pass.

Run npm run test:regression:live-times for real OpenRouter interpretation, verified Geoapify places, forced provisional recovery and real Mapbox fitting. Latest result: Pristina, Paris and Tokyo pass, including explicit afternoon coffee. Latest npm run test:regression:live-account also passes automatic exact three-stop category/time review and guided Paris review at 375/768/1440 px. It prepared unsaved reviews; its automatic schedule was not provisional. These results supersede earlier meal-time failures, without closing mixed active-journey routing, whole-trip counts, broader meal-role evaluation or hosted checks.

## Active-journey mixed additions - 2026-09-28

QA-AI-05 is fixed. npm run test:regression:active-mixed covers nine fixture cases (same-day and two-day mix at 360/768/1440 px, contextual approval, discard and retry). It failed before the routing fix and now belongs to the default regression runner. Ordinary saved-day cases remain passing.

Backend tests cover active visit ordering, infeasible meals, immutable time blocks, untimed role output, bounded invalid-selection repair, per-slot eligible references, insufficient distinct meal venues, journey snapshots, no partial multi-day proposal, and retryable invalid-model errors. All 254 server tests pass.

The new local real-token saved-plan test failed before migration and passes afterward: pending review performs no itinerary writes, owner-only atomic apply preserves visited/skipped/current state and visit order/times, repeat apply is safe, and stale/missing journey snapshots or new stops before existing visits are rejected. The validation-only migration is applied locally and to linked development; final remote dry run is up to date.

Real AI/Geoapify/Mapbox active/future-day planning passed with five distinct new role slots per day and preserved existing visits. npm run test:regression:live-active-browser passes real login and a mixed two-day review from an existing journey on the authorized saved trip; five additions are reviewed for each requested day at 375/768/1440 px. Discard preserves itinerary and progress. It does not apply to the user's trip. Provider/model outputs may still vary; these checks do not close QA-AI-04, broader role evaluation or hosted release coverage.

## QA-AI-04 count scope regression

- Real OpenRouter matrix: total vs daily, explicit even distribution, daily-to-total correction, follow-up allocation, dates and mixed preferences; 16/16 pass.
- npm run test:regression:live-count-browser: real signed-in Rome trip brief; six total blocks selection until two per day is supplied. Three real-provider day previews each contain two stops; exact final review contains six. Responsive checks at 375/768/1440 px pass. Review is discarded; no trip is created.
- Focused server/client regressions cover malformed model scope, missing API questions, negated daily counts and clarification. Full suites: 257 server / 128 client passing.
- Uneven automatic allocations are outside this fix; use Choose with me day by day.

## QA-AI-03 role/category coverage

Real UI runner: npm run test:regression:live-role-browser, covering Pristina three-stop meals/sight, Paris five-stop meals/coffee/two sights and Tokyo two cafes/two sights with meals excluded. It checks selected provider categories and their assignment to explicit times in final review, exact counts, page errors, and 375/768/1440 px. Proposals stay unsaved. Independent real-AI runner: npm run test:regression:live-role-mix, covering eight wordings, repeated individual entries, typos, zeros and incomplete/broad interests. Unit tests reject category substitution on any day, verify bounded AI repair, malformed output and total mismatch. Provider categories do not establish breakfast menu availability or opening hours. Guided manual choices remain user-controlled; this new browser matrix exercises Plan for me.

Latest QA-AI-03 evidence: final unfiltered role UI matrix 3/3; role wording matrix 8/8 on two consecutive runs; 265 server tests and 128 client tests passing, both production builds passing. Earlier failing role-matrix reports are superseded by the final ignored artifacts.

## QA-AI-06 invalid default schedule recovery

Real signed-in Ibiza December 22-25 2026: destination/dates, surprise me, Balanced walking, four successful provider day previews, Review before saving, no trip writes. Two days use provisional recovery. Unit regressions cover shortened default visits, exact reserved times/durations, genuinely impossible reservations, untimed generated instructions, and written English/Albanian/German clock expressions. Automatic requests preserve original user time preferences separately from generated meal hints. Explicit-count flows still retain their existing limits; final route/walking review is not bypassed. Earlier intermediate runs reproduced schedule and concurrent-request failures; the final Ibiza report supersedes them for this scenario.

QA-AI-07 destination corrections: focused service regression verifies locality support and wrong-country exclusion. Real AI/Mapbox runner verifies reported Albanian coastal-place corrections and related country/city/diacritic cases. Signed-in browser uses real planning/search/preview requests in both planning modes at 440px and asserts no Colombian Albania choices; no itinerary is generated or saved.

QA-AI-08: scheduled single cafe at 08:00, ordinal day targeting and contextual delegation. Unit tests catch single-category/ordinal routing gaps; UI browser fixtures verify proposal review and no writes at 360/768/1440 px. Independent real-provider service check verifies one cafe at the requested time while retaining an existing visit and journey snapshot. Untimed discovery remains covered by AiGuidePage tests.

QA-AI-09: stop/place/activity synonyms, unknown category clarification and follow-up request retention; scarce category pools produce explicit partial reviews without substitutions; empty pools ask for alternatives. Exact saved overlap regression covers 09:00 for 77 minutes versus 09:10. Recovery browser fixtures use mocked providers; separate service runner checks real AI wording and provider cafe verification.


QA-AI-10 sparse new-trip coverage: Jest checks one verified place across three days, empty discovery, fixed dates, requested-role filtering and default alternatives. `live-sparse-trip.cjs` checks real Spille discovery and AI visit schedules without database writes. Latest sparse-flow browser smoke is still pending.


QA-SCHEDULE-01: focused Jest covers cascade with walking, retained gaps/order, fixed/completed protection, earlier conflicts, midnight limits, final flexible stop and hours/minutes conversion. UI regression proves one-click save without extra review. item-schedule-browser.cjs covers responsive actual browser interactions with fixtures; live-item-schedule.cjs verifies real Supabase atomic mutation and Mapbox walking without modifying existing saved trips.


2026-09-29 P13-T6/T7: overview-map.cjs passed at 360/768/1440 px with fixtures: overview counts/routes/outage retry, empty days, selected map stop and day, unsaved notes, journey progress, no duplicate List/Map controls, Guide visible on desktop, no writes. QA-AI-11 has React UI cases before/during journeys and a separate live OpenRouter city-scope evaluation. Hosted/device checks are not implied.


QA-AI-12: repeated-category-clarification browser case passed phone/tablet/desktop using HTTP fixtures; latest answers retain Day 1 while another day is selected, reach exact review, and produce no writes. Separately, real AI/provider Milan restaurant recovery passed on one authorized saved trip. Reutlingen surprise/park recovery passed with synthetic itinerary data and real providers. Unit tests cover anchored duplicate-city resolution, parks, and exhausted discovery pages.

QA-AI-13: actual local signed-in browser reproduced the Milan Day 1 and Day 2 failures, then both returned successful real-provider proposals after order-preserving recovery. Existing times/order were verified against the response; no apply request was made. Focused Jest coverage forces malformed AI schedules with final untimed existing stops and new sights/parks/shopping, checks real walking fitting through fixture legs and rejects an incompatible explicit time. This verifies proposal preparation, not a persistence or hosted deployment check.


## Phase 14 screenshot inventory

The current per-conversation inventory is docs/references/chat-regression-inventory.md. CHAT-01 replaces the misleading repeated-category fixture: one sight answer now leads to exactly one sightseeing fixture for Day 1, while Day 3 is selected, with no writes or repeated clarification. A backend contract checks one verified sightseeing role/category and preserved extraction context. These are mocked checks; historical representative live runs do not prove the exact latest screenshot sequence. Correction, cancellation, unrelated-question and repeated-request variants are explicit open P14-T2 cases.
