# TravelMind: use and test the planning flows

You can start testing locally now. Some workflow polish remains open in phases.md. Use a clearly named test trip if you intend to save it.

## Before starting

1. Start the project using the normal development command and open the local app.
2. Sign in. Open Plan with AI and select **New trip or general questions**.
3. Start each independent scenario in a fresh tab so its unsaved brief is separate.
4. Keep the browser console and Network tab available when reporting a failure. Never share tokens, passwords or API keys.

## Plan for me

1. Choose **Plan for me**.
2. Send: “Plan Paris, France from 20 May to 22 May 2027.”
3. When asked what to see or eat, answer: “One cafe, two sights, breakfast and dinner each day. Coffee at 15:00.” You can also answer “Surprise me.”
4. If you have not already stated a walking preference, choose the walking button: less (2 km), balanced (4 km), or more (6 km). These are daily distance budgets, not guarantees that every requested stop will fit.
5. Optionally add your hotel, select the verified match, and choose whether to return there. Check the displayed address.
6. Wait for the draft. Open **Plan** and inspect every day: stop count, categories, dates, requested times, and walking route. Suggestions are not saved yet.
7. Try a correction in Guide, such as “Coffee at 16:00 instead.” Check that the change affects the intended day and leaves other requirements intact.
8. In **Review before saving**, resolve any walking warnings by editing stops or explicitly accepting the displayed distance. Recheck the final distance if it changes.
9. Prepare the final review if that button is shown. Read the exact stops and times. Only **Confirm and create trip** saves the proposal.
10. If saving, verify the trip in My Trips, refresh, and check the saved days/stops. Otherwise discard the review.

Expected: questions appear before their answers; earlier questions do not change after later replies. “Surprise me” answers the interests question. Walking selection comes afterward. Dates and requested categories survive follow-ups. No trip is created before confirmation.

## Choose with me

1. Start a fresh tab and choose **Choose with me**.
2. Describe destination and dates, for example “Paris, France, 20 May to 22 May 2027; sights and local food.”
3. Answer any missing-detail questions and choose a walking budget when offered.
4. Optionally choose a verified hotel/start point.
5. Click **Find places** when shown. Use Sights, Restaurants, Cafes, Parks or Shopping to browse verified candidates.
6. Click **Include in preview** for each place you want. Use **Show another** to browse further. Check selected places for duplicates and unwanted choices.
7. Click **Schedule selected places in Plan**. Select the intended day and set start/end times and preferences.
8. Click **Suggest day plan**. Inspect the order, visit times and route. If AI scheduling fails, **Build manual plan** provides an editable draft; review it carefully.
9. Click **Add this day to trip preview**. Repeat for other dates, checking that places stay on the intended day. Unplanned dates can remain empty.
10. Return to Guide and prepare the exact final review. Confirm only when it matches your choices; otherwise edit or discard.

Expected: choosing a place does not save it or schedule it automatically. Scheduling creates an unsaved day preview. Confirmation saves the reviewed trip. Switching Guide/Plan/Map preserves the draft within the tab.

## Additional checks

- Send dates, interests and walking in one message; answered questions should not be asked again.
- Ask for “six stops total across three days.” The app should clarify allocation; “two per day” should produce six total, not eighteen.
- Test short replies, spelling errors, and “what do you mean?” Check conversation order and retained dates.
- Test phone, tablet and desktop widths. Buttons and the chat composer should remain usable without horizontal page overflow.
- Save one test trip, start a populated day's journey, mark a stop visited, skip another, then refresh. Progress should remain.
- Location directions require browser permission and may be approximate. Check the starting marker before following them.
- If a provider fails, retain the brief/selected places, retry once, and report persistent failures. An invalid schedule error is a failed test, not a completed plan.

## Report a bug

Record the planning mode, exact messages in order, clicked buttons, expected result, actual result, screenshot, time, and failing endpoint/status if available. Mention whether the trip was saved. Opening hours, menus and bookings are not verified by venue categories; check them separately before travel.
