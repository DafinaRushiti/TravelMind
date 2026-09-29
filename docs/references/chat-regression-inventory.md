# Reported chat regression inventory

Phase 14 / P14-T1, 2026-09-29. This inventory distinguishes available conversation text from historical descriptions. Uploaded originals are not stored in the repository; do not claim every screenshot has been replayed. Rows marked historical need the original transcript before an exact replay can be claimed.

## Coverage levels

- Contract: production service/component code with controlled dependencies.
- Browser fixture: real React interaction with mocked auth/API/providers; proves routing and presentation, not live interpretation.
- Live service: real model/providers, potentially synthetic itinerary/persistence; not equivalent to a signed-in save.
- Live account: real signed-in application/providers; explicitly record preview-only versus persisted changes.

Recorded historical results in phases.md are dated evidence, not fresh runs. Each new report must identify its execution date, provider mode and actual outcomes. Never derive an expected category from an unrelated canned response.

## Available and previously recorded scenarios

| ID | Message sequence / provenance | Required outcome | Existing checks and gaps |
| --- | --- | --- | --- |
| CHAT-01 | Available screenshot: `i want to add a new place for day 1` -> `sight`. Screenshot also shows the original request repeated afterward. | With Day 3 selected, one category answer produces exactly one sight proposal for Day 1; retains original request; clears clarification; no cafe substitution or save before confirmation. | Corrected repeated-category-clarification browser case at 360/768/1440; CHAT-01 backend contract. This run covers the successful first answer; repeating the original after an unanswered/failed continuation remains a T2 case. Exact live screenshot sequence has not been run. |
| CHAT-02 | Recorded case text: `hey i want for the second day to add a new caffe at 8 o clock` -> `u should do it for me`. Original screenshot transcript is not locally archived. | One cafe at 08:00 on Day 2 while Day 1 is selected; delegation preserves exact review, no implicit write. | single-cafe-ordinal browser fixture; live-single-cafe-proposal service evaluation. Full exact live-account replay remains unverified. |
| CHAT-03 | Recorded case text: `i want to vist 1 caffes and 2 spots today and 2 for food 1 to eat dinner and 1 for breakfast`. Original screenshot provenance needs reconciliation. | Five new stops: one cafe, two sights, breakfast and dinner; requested day; no save before review. | original-typos fixture; backend mixed-role tests; real role-mix evaluations are representative rather than proof of this exact transcript. |
| CHAT-04 | Historical date correction report: Tirana October 30-November 1 and `what do u mean, i told u`. | Retain destination and both dates; explain the outstanding question rather than repeating dates. | live-brief-regression / live-brief-browser and planning-context contracts; full original transcript not available in this inventory. |
| CHAT-05 | Historical whole-trip versus per-day count report. | Clarify total distribution, preserve corrected scope; final counts match the accepted scope. | live-count-scope-browser, live-mixed-conversations and automatic-trip-plan contracts. Original screenshot sequence not reconstructed. |
| CHAT-06 | Historical requested breakfast/dinner/coffee times and category substitution reports. | Exact accepted times attach to the correct verified roles, including invalid-schedule recovery; unmet requests are explicit. | live-visit-time-recovery, live-role-mix, live-role-mix-browser, live-account-browser and backend contracts. Representative live checks do not establish every original screenshot. |
| CHAT-07 | Historical destination correction: Ksamil -> Dhermi -> country clarification. | Replace destination consistently; retain dates/preferences unless corrected; never add a city name as an activity. | live-destination-correction and live-destination-correction-browser. Reconcile exact original transcript before calling it an exact replay. |
| CHAT-08 | Historical saved active-day additions/infeasible planning reports (Milan Days 1/2). | Preserve saved order, existing times, progress and requested role; prepare feasible additions or explain the actual conflict. | live-active-untimed-addition-browser (preview only), active mixed fixtures and backend fallback contracts. Exact original transcript remains historical. |
| CHAT-09 | Available UI request: Explain this place should open Guide and retain the selected place for follow-ups. | Selected place context, sourced answer/fallback, no arrival/progress mutation just from asking. | inline-journey browser fixtures, JourneyGuide/client and journey/backend contracts. Factual source accuracy and original full chat text require separate live/manual evidence. |
| CHAT-10 | Available recovery screenshots: Check new trip status opens a very long earlier-confirmation list. | Compact review without losing exact changes, expiry or already-saved status; Dismiss affects only the local reminder. | Existing ProposalRecovery contracts test safety; compact presentation is outstanding P14-T7, not a passing UI regression. |
| CHAT-11 | Available screenshot: `add 1 more spot in day 1 in amsterdam` -> `cafe` -> review/save messages. | Retain one new cafe and Day 1, show review before saving, retain existing visits. | Exact text now has a pending Guide component regression for retained request/day and zero apply calls before confirmation. Real local one-cafe corrected-day semantics and exact confirmed one-sight preservation are separate T8 checks; no exact live Amsterdam replay is claimed. |
| CHAT-12 | Available screenshot: `can we replace the starbucks with another local coffeshop instead`. | Explain the unsupported combined replacement, give the manual Plan alternative and make no partial mutation. | Exact text now passes the unsupported-action Guide regression with zero AI calls/writes. One-action replacement is not implemented or claimed. |

## Follow-up acceptance cases (not claimed passing)

- CHAT-01-CORRECTION: pending Day 1 request -> `Actually Day 2` -> `sight`; retain count/time and target only Day 2.
- CHAT-01-CANCEL: pending request -> `Cancel`; clear it without a proposal or itinerary write.
- CHAT-01-QUESTION: pending addition -> a place explanation/general question; answer that question without interpreting it as the category.
- CHAT-01-REPEAT: repeat the original request after clarification failure; avoid duplicated turns, lost category and wrong target day.
- CHAT-01-FAILURE: provider fails after the category answer -> retry; retain one sight, Day 1 and unsaved status.
- CHAT-DAY-EXTEND: distinguish planning an existing day from extending dates/creating a day; pending P14-T6.

For every live run, inspect verified IDs/categories, proposal day/count/time, retained visits, and write status. One prepared proposal does not prove category understanding. Add cases for other historical screenshots when their exact conversation is recovered; this inventory is deliberately incomplete about unavailable transcripts.

## P14-T8 evidence update - 2026-09-29

See [feature verification and execution boundaries](p14-t8-verification.md) for fresh real-AI, real-local-database and responsive fixture results. Earlier rows remain the historical T1 inventory: CHAT-10 compact recovery and CHAT-DAY-EXTEND were subsequently completed in T7/T6 with focused contracts and responsive fixtures. CHAT-01 now has a real signed-in local replay asserting one verified sight for explicit Day 1 while Day 3 is selected, exact confirmation, retained fixed visit fields and persisted reload. Correction/repeat/cancellation have live local evidence; unrelated questions, asynchronous races and provider failures retain controlled dependency coverage. CHAT-09 has real matched landmark-source follow-ups plus fixture Plan-to-Guide context tests. Unavailable original transcripts remain unclaimed.


## P14-T2 local verification - 2026-09-29

AiGuidePage.pending.test.tsx now covers CHAT-01-CORRECTION, CANCEL, QUESTION, REPEAT and FAILURE with real component/request routing and mocked HTTP. It also checks late proposal responses after cancellation and trip switching. pending-saved-request.test.ts checks preservation of count/time text through day/category correction and avoids treating explanation/questions as short answers. The 28 responsive saved-day preview fixtures still pass, including CHAT-01 at all three widths. These cases establish local state/request behavior; no new live-model understanding, hosted persistence or sourced-answer accuracy is claimed. T3 remains responsible for broader supported intent/date routing and T4 for conversational presentation.


## P14-T3 routing coverage - 2026-09-29

saved-request-routing.test.ts covers 19 deterministic cases for read-only explanations, explicit numeric/ordinal/written day references, destination-local today/tomorrow at a UTC date boundary, ISO dates, conflicting/missing dates, ordinary discovery, mixed additions, day planning, active adaptation and unsupported combined/exact-place/day-extension requests. AiGuidePage.pending.test.tsx adds actual request-boundary checks: explicit Day 1 revision while Day 3 is selected, no provider calls for an invalid day or unsupported compound action, and no guidance for a place on the wrong selected day. Existing Guide tests and 28 responsive saved-day preview cases remain passing. Cross-day generic saved-day generation and cross-day explanations give a select-day/manual alternative; exact-place copying and day extensions are not claimed implemented. No fresh live-AI evaluation was performed.


## P14-T4 conversation feedback - 2026-09-29

Clarification history now intentionally remains visible after an answer or cancellation; only active category controls disappear. CHAT-01 browser assertions were updated accordingly. The phone case uses the Sight button and verifies focus returns to the composer; tablet/desktop use typed answers. All three check control overflow. Component regressions verify one clarification turn, button request/day retention, cancellation without calls, and ready/saving/saved behavior with a delayed save acknowledgement. Full Jest passes 507 tests and the saved-day preview fixtures pass. No live provider evidence is added by this UI change.


## P14-T5 action integrity audit - 2026-09-29

- Saved-day approval no longer searches old chat history to restart cancelled/discarded requests. Only the current reviewed proposal can be confirmed.
- Saved-day confirmation checks expiry at execution time for button and chat approval; a synchronous submit lock prevents duplicate apply calls. Discard is blocked during saving or an unresolved apply failure.
- Uncertain saves use GET /api/ai/itinerary/day-proposals/:id. Applied status refreshes saved data without another apply; pending status enables retry of the same exact ID. New actions remain blocked until status is checked. Snapshot reads filter owner ID and use existing RLS, with no AI/provider call or write.
- Late save acknowledgements cannot clear a different currently displayed proposal/trip. Existing new-trip/revision exact-review, expiry/status recovery, fixed-time/order/progress and atomic apply tests remain in the suite.
- Fresh evidence: 30 saved-day browser fixtures with mocked providers; full Jest milestone 214 client + 300 server, followed by the added pending-status retry case; focused pending integration tests include duplicate submit, lost-response applied/pending, cancelled approval and expired approval. Both builds pass.
- No new schema or live database mutation was performed. Existing atomic ownership/revision/journey checks remain backend/database responsibilities; this run does not claim a new hosted or live-provider verification. Refresh presentation and broader saved-day recovery integration remain P14-T7; broader end-to-end/live evidence remains T8/T9.
