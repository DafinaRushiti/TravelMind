# Local browser checks

## Repeatable regression suite

Existing scripts cover several journeys already. Run the shared fixture suite with Vite at `http://127.0.0.1:5174`:

```powershell
npm run dev:client -- --host 127.0.0.1 --port 5174
# In another terminal:
npm run test:regression
```

Use `node e2e/regression-suite.cjs --browser-only` or `--contracts-only` for focused runs. The runner continues after failed groups, returns a failing exit code if any group fails, and writes per-group logs plus `e2e/.artifacts/regression-report.json`. Filtered runs write separate browser/contracts report files. Windows browser fixtures use installed Edge. Fixtures read only the public Supabase URL from `client/.env` to seed a fake browser session; they intercept authentication and application/provider calls. No private key, account creation or live provider spend is required.

Read [coverage.md](coverage.md) for the distinction between UI fixtures, backend contracts, live AI evaluation and database/device checks. The runner does not execute the live scripts below automatically.

The runner includes `saved-day-mixed-plan.cjs` for saved-trip mixed-category proposals and `guided-day-spread.cjs` for distributing selected places across a new trip. Run either file alone to inspect scenario-specific results.

These scripts exercise local TravelMind with disposable local Supabase accounts. They refuse non-local frontend/Auth URLs and delete the accounts they create when given the local service-role key. They use live configured Mapbox, Geoapify, and OpenRouter keys on the backend; never pass those keys to the browser container.

1. Start local Supabase with `npx supabase start` and build the server from the repository root.
2. Start the server with its usual private provider variables and override `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` with the local status values. Set `CLIENT_URL=http://host.docker.internal:5173`.
3. Start Vite with `--host 0.0.0.0`; set `VITE_API_URL=http://host.docker.internal:3000`, `VITE_SUPABASE_URL=http://host.docker.internal:54321`, and `VITE_SUPABASE_PUBLISHABLE_KEY` to the local anon key. Use the normal public Mapbox browser token.
4. In PowerShell at the repository root, run:

```powershell
$localStatus = npx supabase status --output json | ConvertFrom-Json
docker run --rm -e "LOCAL_SUPABASE_SERVICE_ROLE_KEY=$($localStatus.SERVICE_ROLE_KEY)" -v "${PWD}:/work" -w /work mcr.microsoft.com/playwright:v1.55.0-noble node e2e/local-browser-smoke.cjs
docker run --rm -e "LOCAL_SUPABASE_SERVICE_ROLE_KEY=$($localStatus.SERVICE_ROLE_KEY)" -v "${PWD}:/work" -w /work mcr.microsoft.com/playwright:v1.55.0-noble node e2e/local-planning-flow.cjs
docker run --rm -e TRAVELMIND_WIDTH=1365 -e "LOCAL_SUPABASE_SERVICE_ROLE_KEY=$($localStatus.SERVICE_ROLE_KEY)" -v "${PWD}:/work" -w /work mcr.microsoft.com/playwright:v1.55.0-noble node e2e/local-planning-flow.cjs
```

Set `TRAVELMIND_SCREENSHOTS=1` in a container command to save ignored screenshots under `e2e/.artifacts/`. The scripts cover representative widths, axe-core checks, mobile menu keyboard behavior, and the signed-in new-trip journey. Provider output varies; an invalid AI day plan must recover through the manual draft and exact review. Focused Jest/database tests cover the other ownership, stale-state, and fixed-commitment scenarios.

For a small live Commons coverage sample, build the server and run `node e2e/local-photo-coverage.cjs` with the local `server/.env`. It prints names and photo availability for five Geoapify sights near each of Paris and Barcelona; it is a sample, not a full coverage metric.

### UI refinement fixture
With the client at http://127.0.0.1:5174, run node e2e/ui-refinement.cjs. This mocks auth/application/provider responses and checks the public/auth pages, signed-in page widths, legacy trip redirects, visible journey photography, and retained explanation follow-ups at 360/768/1440 px. It does not send email or validate live historical source coverage. Screenshots go to ignored e2e/.artifacts.
The fixture also checks that selecting a different trip day keeps the Plan view and that the latest explanation keeps the attributed photo beside its text.

### Origin planning regression

With Vite running on `127.0.0.1:5174`, run `node e2e/origin-flow.cjs`. The Edge fixture covers a new automatic draft, explicit hotel-match confirmation, retention of visit times, the separate return-walk choice, final-review snapshots and start/finish markers at 360/768/1440 px. API and authentication responses are fixtures, and the Mapbox style is intentionally empty; this run does not verify real tiles or physical-device GPS. Screenshots stay in ignored `.artifacts`. Real-token local database tests in `server/src/db-tests/trip-origin.test.ts` independently verify atomic save and ownership. Live Geoapify/Mapbox checks use backend keys without exposing them.

### Remaining journey adaptation

`node e2e/journey-adaptation.cjs` uses a client on `127.0.0.1:5174` and a backend on `127.0.0.1:3004` pointed at local Supabase, with live backend OpenRouter/Mapbox credentials. Set the three `LOCAL_SUPABASE_*` variables from local Supabase status. The browser bridges its auth session/API calls to that local account without changing the client environment file. The script seeds owned mapped Milan stops as fixtures (not new place-discovery evidence), then checks fatigue at 360px, reported closure at 768px and one hour remaining at 1440px. It verifies live AI/route responses, untouched data before confirmation, fixed/visited protection, exact apply, idempotent retry, resume, refresh and no page overflow. Photos are intentionally unavailable fixtures. Disposable users are deleted; screenshots remain ignored under `.artifacts`. This does not replace hosted smoke tests or physical-device GPS checks.

Saved-day verified preview stage: `node e2e/saved-day-mixed-plan.cjs --preview-only` runs 16 mocked browser scenarios covering mixed quantities, spelling variations, explicit times, existing stops, day selection, discard and retry. The default full file also checks confirmation and follow-up behavior. The regression runner includes both stages.

### Real AI brief regressions

With the local Vite frontend running on port 5174, run `npm run test:regression:live-brief`. It reads provider configuration from ignored `server/.env`, uses real OpenRouter requests and saves reports under `.artifacts`. It tests date ranges and conversational follow-ups through the real planning service and browser UI. Auth/destination responses in the browser check are fixtures; it performs no database writes. These paid checks are explicit and separate from the ordinary mocked regression runner.

Current saved-day status: `node e2e/saved-day-mixed-plan.cjs` passes the 18 browser fixture cases, including explicit confirmation and chat approval. `node e2e/guided-day-spread.cjs` covers 14 selected places spread over five days at phone, tablet and desktop widths. `npm run test:regression:live-saved-day` uses real OpenRouter, Geoapify and Mapbox with synthetic saved itinerary data; it makes paid calls. The saved-plan migration is applied locally and on the linked hosted development project. Signed-in hosted application smoke verification remains open.

### Current real-AI checks

`npm run test:regression:active-mixed` runs nine active-journey browser cases with Vite on `127.0.0.1:5174`: a mixed proposal and two-day request at 360/768/1440 px, contextual approval, discard and provider retry. Auth/providers are mocked. The group is now included in the default regression runner after fixing QA-AI-05. Report: `.artifacts/saved-day-mixed-active-report.json`.

`npm run test:regression:live-active-mixed` builds the server and checks active/future-day mixed planning with real OpenRouter, Geoapify and Mapbox, using synthetic itinerary/journey data and proposal storage. It asserts five additions per day, preserved existing time/identity and distinct new places. It makes paid provider requests but does not modify real trips.

`npm run test:regression:live-active-browser` signs into the local app using `TM_SMOKE_EMAIL` and `TM_SMOKE_PASSWORD`. Run only with permission to disclose the chosen trip to the configured AI provider. It uses the existing `Pristina trip` (or `TM_SMOKE_TRIP_TITLE`) with an existing journey and days 2/3, requests the mixed additions, verifies exact review at 375/768/1440 px, discards and compares saved itinerary/progress before and after. It never starts a journey or applies the proposal. Authentication stays in memory; the ignored report contains counts, roles and safe error diagnostics. Latest run passes; this complements local database apply/stale/owner tests.

`npm run test:regression:live-account` runs `live-account-browser.cjs` against the local app (default `http://localhost:5173`). Set `TM_SMOKE_EMAIL` and `TM_SMOKE_PASSWORD` in the process environment. It uses real browser sign-in and provider requests, with no HTTP/auth mocks. Assertions cover one-day stop count, meal times, categories, and guided Paris scheduling/review at 375/768/1440 px. A preference mismatch fails the command; assertions are not silently loosened.

Default mode creates pending reviews but no trip. Set `TM_LIVE_ALLOW_WRITES=1` to also save a uniquely named QA trip, check journey progress/refresh/completion, and delete only that trip after verifying its identity. Use a test account for repeated write checks. Edge is the default; `TRAVELMIND_BROWSER_CHANNEL` can select another installed channel. Credentials and auth storage stay in memory. Provider calls may incur charges. Reports go to ignored `.artifacts/live-account-browser-report.json`. Latest run: sign-in, automatic three-stop category/time review, and guided responsive review passed after the requested-time fix. See `docs/qa-status.md` for remaining defects.

`npm run test:regression:live-times` builds the server and runs `live-visit-time-recovery.cjs`. It uses real OpenRouter to map explicit breakfast/dinner/coffee times to real Geoapify places, deliberately invokes production provisional recovery, and checks real Mapbox travel fitting without moving those times. Three cases cover Pristina, Paris and Tokyo. It reads ignored backend provider configuration, makes paid requests, and does not sign in or write trips. Results go to `.artifacts/live-visit-time-recovery-report.json`. This complements the browser test: the browser verifies exact review, while this script forces the recovery branch.

Run `npm run test:regression:live` to build the server and run the real OpenRouter brief, saved-day proposal and guided-day scheduling checks. The saved-day and guided-day checks also call real Geoapify and Mapbox. They make provider calls and use synthetic trip/auth state; the scripts do not save to hosted Supabase. `npm run test:regression:live-brief` additionally runs the real-AI browser check when Vite is serving `http://127.0.0.1:5174`. The ordinary `npm run test:regression` uses HTTP fixtures and makes no real AI calls.

`npm run test:regression:live-mixed` runs five additional real-AI brief scenarios: a dense meal/coffee request, later stop-count and walking corrections, dates supplied in a second message, a walking reversal, and an impossible date. The full live runner also includes this matrix and the three-city guided-day matrix. The browser runner includes `journey-recovery.cjs` for retry, refresh, visit, skip, and day completion. Results are written to ignored `.artifacts` files.

### Real count scope browser check

npm run test:regression:live-count-browser requires the local app and TM_SMOKE_EMAIL / TM_SMOKE_PASSWORD in process environment. It uses real OpenRouter, Geoapify and Mapbox calls (which may incur charges), with Edge by default. It verifies a six-total/three-day clarification followed by two-per-day planning, exact six-stop review and responsive widths; it discards the pending review without saving a trip. Credentials stay in memory. The ignored report is e2e/.artifacts/live-count-scope-browser-report.json.

### Real requested-role UI regression

npm run test:regression:live-role-browser requires the running local app and process variables TM_SMOKE_EMAIL / TM_SMOKE_PASSWORD. It signs in with Edge and uses real AI, Geoapify and Mapbox for three unsaved one-day trips: Pristina breakfast/sight/dinner, Paris breakfast/two sights/coffee/dinner, and Tokyo two cafes/two sights with no meals. Assertions inspect provider categories, exact final-review counts, the category assigned to each requested visit time, page errors and responsive widths (375/768/1440). No trip is saved; pending reviews are discarded. The ignored report is e2e/.artifacts/live-role-mix-browser-report.json. Real provider billing applies. A failed assertion waits briefly for the outstanding schedule request to release the account before the next case.

npm run test:regression:live-role-mix builds the server and evaluates eight real-AI interpretations: complete written/numeric quantities, misspellings, explicitly timed meals, cafes without meals, lunch without coffee, repeated individual array entries, broad interests and an incomplete mix. It performs no writes. Its ignored report is e2e/.artifacts/live-role-mix-report.json. TM_ROLE_CITY can filter the browser runner during failure investigation; use the unfiltered run for completion evidence.

## P14-T8 real local feature gate

After the required migrations are applied to a running local Supabase and `npm run build` succeeds, run `node e2e/p14-local-feature-flow.cjs`. It reads local CLI credentials in memory, verifies the loopback database URL, creates a disposable confirmed user, serves its own Express API and Vite frontend on port 5175, and signs in through the real browser. Port 5175 must be free. Provider configuration comes from ignored `server/.env`; private keys remain on the backend. The runner never uses the supplied personal account or modifies existing trips.

Checks assert explicit-day/category/count additions, no itinerary mutation before review, exact confirmed persistence, fixed-stop retention, correction/repeat/cancel, a verified hotel return route, active revision and idempotent apply, and matched selected-place source follow-ups. The child `live-account-browser.cjs` additionally checks automatic trip creation/save/reopen/journey refresh and guided responsive review. All local user data is deleted in `finally`. `--saved-only` reruns the saved-trip checks without repeating the new-trip child; its report does not replace that child's separate evidence.

Paid live providers are used. A development-only usage exemption is recorded; production quotas are not tested. An invalid active revision may be retried once only after asserting unchanged itinerary and progress; the report records that retry, and still requires exact successful results. Safe schedule diagnostics include constraints and generated short IDs/times, not credentials or full prompts. Reports are ignored `p14-local-feature-report.json` and `p14-local-new-trip-report.json`. Fixtures, live synthetic provider cases and real local persistence are listed separately in [the T8 verification record](../docs/references/p14-t8-verification.md). Hosted release and physical-device travel checks remain separate tasks.

Manual usage/testing walkthrough: docs/manual-testing.md. Real Ibiza question-order check: node e2e/live-walking-question-order.cjs with TM_SMOKE_EMAIL and TM_SMOKE_PASSWORD in the process environment. It verifies interests, surprise me, delayed walking buttons, responsive widths and commencement of selection. Its report is ignored under .artifacts; it does not assert schedule success or save a trip.

node e2e/live-ibiza-schedule.cjs uses real signed-in AI/Geoapify/Mapbox for Ibiza December 22-25 2026, surprise me and the Balanced button. It checks all four day previews and arrival at Review before saving. It creates no trip and does not assert final confirmation/persistence. Credentials use TM_SMOKE_EMAIL/TM_SMOKE_PASSWORD; reports are ignored under .artifacts. Provider billing applies.

Journey layout regression: ui-refinement.cjs now includes ten-stop journeys and long explanations at 360/768/1440 px. It checks controls outside Chat messages, Mark visited remaining visible while reading history, and automatic chat scrolling after another explanation. Set TRAVELMIND_BROWSER_URL to override its default port 5174. This is a browser layout fixture, not a real-AI evaluation.


### Inline Plan journey

With Vite at http://127.0.0.1:5174, run node e2e/inline-journey.cjs. Mocked Edge fixtures at 360/768/1440 px cover Start/Continue entry into Plan, compact thumbnails/credits, selected-stop Guide and follow-up questions, visiting/skipping/finishing, failed-advance retry after refresh, reopening completed stops, keyboard expansion, and page overflow. The report and screenshots are in e2e/.artifacts/inline-journey*. Auth, API, photos and source replies are mocked; this does not replace real-provider, hosted or physical-device verification.


### Plan walking timeline (P13-T3)

With Vite at http://127.0.0.1:5174, run node e2e/plan-walking.cjs. Eighteen mocked Edge cases cover hotel-to-first-stop, correctly indexed between-stop legs, optional returns, a single-stop hotel round trip, missing-location gaps, route outage/retry, and no-route replies at 360/768/1440 px. The report is e2e/.artifacts/plan-walking-report.json. Auth, itinerary, origins, and Mapbox responses are fixtures; this verifies presentation and recovery rather than live route accuracy or GPS.

Destination corrections: after npm run build -w server, run node e2e/live-destination-correction.cjs for real OpenRouter and Mapbox checks. node e2e/live-destination-correction-browser.cjs uses the local app on localhost:5173 and TM_SMOKE_EMAIL/TM_SMOKE_PASSWORD for the signed-in 440px conversation in both planning modes. Neither runner saves trips. Includes the reported Ksamil -> Dhermi -> country clarification, city-only replacements, country-only corrections and accented spelling. Reports are ignored under .artifacts.

Single scheduled saved stop: TRAVELMIND_BROWSER_URL can override the frontend URL for node e2e/saved-day-mixed-plan.cjs --single-stop. The 360/768/1440 px fixture checks the screenshot's second-day caffe at 8 o clock, while day 1 is selected, and "u should do it for me" without an implicit write. After a server build, node e2e/live-single-cafe-proposal.cjs tests real AI/Geoapify/Mapbox in Vlore with synthetic itinerary/journey/database fixtures; it does not save to Supabase. Reports stay under ignored .artifacts.

Stop/place recovery: node e2e/saved-day-mixed-plan.cjs --recovery checks clarification and partial proposals at 360/768/1440 px using HTTP fixtures. Both cases are included in the ordinary saved-day case collection. node e2e/live-single-cafe-proposal.cjs --clarification independently checks real AI stop/place clarification before a real-provider cafe proposal; itinerary and persistence are synthetic, not account writes.


Sparse new-trip live check: after `npm run build -w server`, run `node e2e/live-sparse-trip.cjs`. It uses configured real Mapbox/Geoapify discovery and real AI visit scheduling for Spille, Albania (October 1-3, 2026). It verifies unique provider-backed place IDs and nonempty schedules; it does not sign in, write trips, or replace a browser UI smoke check.


Manual schedule regressions: `node e2e/item-schedule-browser.cjs` (local client at localhost:5173, overridable with TRAVELMIND_BROWSER_URL) uses controlled auth/API fixtures and Edge at 360/768/1440px. It edits 1h17m to 1h10m, changes 08:00 to 09:00, then verifies a single Save automatically shifts the second visit to 10:18 with eight minutes walking and no confirmation. `node e2e/live-item-schedule.cjs` uses TM_SMOKE_EMAIL/TM_SMOKE_PASSWORD from the environment, real configured Supabase and Mapbox, creates one explicitly named temporary QA trip, verifies atomic shifts/revisions/fixed conflicts, and deletes that fixture in finally. No AI call is needed for deterministic manual timing edits.


Overview/navigation: `node e2e/overview-map.cjs` uses Edge and controlled auth/API/Mapbox fixtures at 360/768/1440 px. It checks route totals and retry, empty days, photos, original Guide/Plan/Map navigation, selected-place persistence, unsaved edits and unchanged journey progress without writes. After a server build, `node e2e/live-guide-scope.cjs` checks a real AI answer to the Milan city question without venue narrowing or journey gating; it is a service evaluation, not a signed-in browser test.


Saved addition recovery: after building the server, `node e2e/live-saved-addition-recovery.cjs` requires TM_SMOKE_EMAIL/TM_SMOKE_PASSWORD and uses the previously authorized Milan saved trip for a real-provider restaurant preview without saving itinerary changes. Its proposal-storage probe uses a nonexistent trip and cannot create a proposal. `node e2e/live-synthetic-stop-recovery.cjs` uses real AI/Mapbox/Geoapify with a wholly synthetic Reutlingen itinerary, checking unclear requests, surprise choices and a later park clarification. Neither runner applies changes. To check UI replies, set TRAVELMIND_BROWSER_URL and SCENARIO_ID=repeated-category-clarification, then run `node e2e/saved-day-mixed-plan.cjs --preview-only`; browser fixtures cover 360/768/1440 px and target-day preservation.


QA-AI-13 browser regression: with the local app running, supply TM_SMOKE_EMAIL/TM_SMOKE_PASSWORD and run `node e2e/live-active-untimed-addition-browser.cjs`. TM_INSPECT_DAY=1 or 2 selects the previously authorized Milan saved-trip case. This uses real sign-in, AI and providers, asserts a prepared proposal with preserved existing order/times, and blocks apply requests. It creates a pending review but never saves itinerary changes. Screenshots and sanitized response reports are ignored under e2e/.artifacts; auth state stays in memory. Requires an account with that Milan fixture; unrelated saved trips are not sent to AI.

For T6-only compact overview checks, run node e2e/overview-map.cjs --overview-only with TRAVELMIND_BROWSER_URL set to the local Vite URL. This skips Map interactions and checks 360/768/1440 px row sizing, stacking, remaining-stop counts, day selection, empty days and route retry. Report: .artifacts/overview-compact-report.json. Auth/providers are mocked.


P14-T1 / CHAT-01: set SCENARIO_ID=repeated-category-clarification and run node e2e/saved-day-mixed-plan.cjs --preview-only with the local client at port 5174 (or TRAVELMIND_BROWSER_URL). This fixture sends the available Day 1 request and one sight answer while Day 3 is selected; it asserts exactly one sightseeing addition, the retained request/day, cleared clarification and zero writes. It no longer forces repeated category questions or substitutes a cafe. Reports record replies, counts, target day, attempts and provider mode. See docs/references/chat-regression-inventory.md for exact versus historical coverage and remaining cases. Mocked UI success is not live-AI interpretation evidence.

P14-T6: node e2e/trip-day-management.cjs with Vite at port 5174 (or TRAVELMIND_BROWSER_URL) checks reviewed extension, zero writes before confirmation, the exact revision/date payload, saved empty-day selection, explicit-day planning with retained count/category, no overflow and no browser errors at 360/768/1440 px. Auth/API/Mapbox are fixtures. Real atomic persistence is checked separately by server/src/db-tests/trip-day-extension.sql against disposable local Supabase state; this browser runner is not live-AI or hosted evidence.

P14-T7 recovery: with Vite at port 5174 (or TRAVELMIND_BROWSER_URL), run node e2e/proposal-recovery.cjs. Nine controlled browser cases cover new-trip, saved-addition and day-revision recovery at 360/768/1440 px: a failed status lookup, compact summary below 300px, collapsed exact day reviews, retained stops/removals, no write before confirmation, uncertain apply, disabled retry/dismiss/chat until status is checked, applied recovery after refresh, target-day Plan links, local-only dismissal, no duplicate apply/delete and no overflow/browser errors. Auth/API/Mapbox are fixtures; reports are ignored under .artifacts/proposal-recovery-report.json. No live AI, hosted write or new schema rollout is claimed.
