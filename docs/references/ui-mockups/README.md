# TravelMind UI mockup review

Workflow update (2026-09-24): use [planning-workflow.md](../../planning-workflow.md) for the approved AI-guided journey. These images remain visual references; references 07 and 09 inform a coordinated Guide / Plan / Map workspace. No updated workspace image has been generated. The old manual-day setup and save-before-add interaction are superseded by the workflow, not required by the images.

Desktop design references generated with the built-in image-generation tool. Implement every page responsively for mobile and tablet as well as desktop; see [the UI design guide](../../ui-design.md). These are visual concepts, not implemented features; place data, routes and profile information are illustrative. Landing and login establish the design direction. Registration password guidance is proposed UI copy, not an implemented authentication policy.

For implementation guidance, screen-to-phase routing, and shared visual rules, see [the UI design guide](../../ui-design.md). For the dashboard, use the [original dashboard reference](../dashboard-reference.png) as the primary layout guide and mockup 04 for TravelMind styling. For My Trips, use the revised variant below.

| Screen | File | Status |
| --- | --- | --- |
| Landing | [01-landing-page.png](01-landing-page.png) | Generated; user liked direction |
| Login | [02-login-page.png](02-login-page.png) | Generated |
| Register | [03-register-page.png](03-register-page.png) | Generated |
| Dashboard | [04-dashboard.png](04-dashboard.png) | Generated |
| Explore | [05-explore.png](05-explore.png) | Generated |
| My Trips | [06-my-trips-v2.png](06-my-trips-v2.png) | Revised: consistent All trips filter and one menu per card; original retained |
| Trip Details | [07-trip-details.png](07-trip-details.png) | Generated |
| Saved Places | [08-saved-places.png](08-saved-places.png) | Generated |
| AI Guide | [09-ai-guide.png](09-ai-guide.png) | Generated |
| Profile / Settings | [10-profile-settings.png](10-profile-settings.png) | Generated |

All ten planned screens are generated. Preserve existing images; use versioned filenames for revisions. The prompts below document the original design intent; the linked images are the current visual references, including the revised My Trips screen. Screen 07's map and sample distances are illustrative and are not validated route data.

## Generation prompts

Reference for Register: `02-login-page.png`. Reference for Dashboard and later pages: `01-landing-page.png`; once generated, the Dashboard may also guide shell consistency.

### 03-register-page

Used prompt:

```text
Use case: ui-mockup. Produce one polished desktop TravelMind web application screen, landscape 16:10, straight-on screenshot without browser/device frame. Reference image establishes original TravelMind mountain/sun logo, navy typography, teal primary actions, subtle aqua contours, white surfaces, gray borders and restrained rounded cards. Match that approved brand faithfully. Large readable typography, accessible contrast, clear hierarchy, practical spacing. No watermark. All travel data illustrative. No ratings/reviews invented as real claims. REGISTER PAGE. Match the reference login's split layout: Barcelona travel photograph on left, white form on right. Brand above form. Heading 'Create your account', subtitle 'Start planning trips your way.' Fields 'Full name', 'Email address', 'Password', password visibility control and helper 'Use at least 12 characters.' Primary 'Create account'. Below 'Already have an account? Sign in'. Subtle Terms and Privacy links, 'Back to home'. Left headline 'Make room for discovery.' No social login, no additional preferences or phone fields.
```

### 04-dashboard

Prepared prompt:

```text
Use case: ui-mockup. Produce one polished desktop TravelMind web application screen, landscape 16:10, straight-on screenshot without browser/device frame. Reference image establishes original TravelMind mountain/sun logo, navy typography, teal primary actions, subtle aqua contours, white surfaces, gray borders and restrained rounded cards. Match that approved brand faithfully. Large readable typography, accessible contrast, clear hierarchy, practical spacing. No watermark. All travel data illustrative. No ratings/reviews invented as real claims. Use consistent application shell: narrow 210px white sidebar with TravelMind logo and Dashboard, Explore, My Trips, Saved Places, AI Guide, Settings navigation. Highlight current page only in pale teal. Top header has destination search and 'Alex Johnson' avatar with 'Demo traveler' subtitle. Content on very pale blue-gray canvas. DASHBOARD active. Three zones: sidebar, broad center, 340px right column. Compact Barcelona destination strip with scenic thumbnail and 'Barcelona, Spain', 'Your next adventure'. Center dominated by detailed pale Barcelona map, labeled place pins, Map/Attractions/Food & Drink filters, zoom controls, selected Gothic Quarter popup with Save and Add to trip. Beneath map 3 recommended place image cards. Right column trip dates 'Apr 12–16, 2027', today's itinerary with 09:00 Sagrada Familia, 12:30 Lunch, 15:00 Gothic Quarter, plus Add a place. Below compact AI Guide panel suggesting nearby stops and button 'Preview suggestions'. Visible subtle 'Demo trip' badge. No weather, sharing, microphone.
```

### 05-explore

Prepared prompt:

```text
Use case: ui-mockup. Produce one polished desktop TravelMind web application screen, landscape 16:10, straight-on screenshot without browser/device frame. Reference image establishes original TravelMind mountain/sun logo, navy typography, teal primary actions, subtle aqua contours, white surfaces, gray borders and restrained rounded cards. Match that approved brand faithfully. Large readable typography, accessible contrast, clear hierarchy, practical spacing. No watermark. All travel data illustrative. No ratings/reviews invented as real claims. Use consistent application shell: narrow 210px white sidebar with TravelMind logo and Dashboard, Explore, My Trips, Saved Places, AI Guide, Settings navigation. Highlight current page only in pale teal. Top header has destination search and 'Alex Johnson' avatar with 'Demo traveler' subtitle. Content on very pale blue-gray canvas. EXPLORE active. Heading 'Find your next favorite place'. Search field 'Barcelona, Spain'. Category chips All, Architecture, Food & Drink, Museums, Parks. Split content: left scrollable discovery results approximately 40%, right dominant interactive-style Barcelona map 60%. Three photo result cards Sagrada Familia, Park Güell, Casa Batlló with category, short descriptions and Save/Add to trip actions. Map pins match selected results. Selected place popup for Park Güell. Clear '12 places in this area', 'Search this area' map control. No reviews or fabricated ratings, no weather. Small 'Sample places' indicator.
```

### 06-my-trips

Prepared prompt:

```text
Use case: ui-mockup. Produce one polished desktop TravelMind web application screen, landscape 16:10, straight-on screenshot without browser/device frame. Reference image establishes original TravelMind mountain/sun logo, navy typography, teal primary actions, subtle aqua contours, white surfaces, gray borders and restrained rounded cards. Match that approved brand faithfully. Large readable typography, accessible contrast, clear hierarchy, practical spacing. No watermark. All travel data illustrative. No ratings/reviews invented as real claims. Use consistent application shell: narrow 210px white sidebar with TravelMind logo and Dashboard, Explore, My Trips, Saved Places, AI Guide, Settings navigation. Highlight current page only in pale teal. Top header has destination search and 'Alex Johnson' avatar with 'Demo traveler' subtitle. Content on very pale blue-gray canvas. MY TRIPS active. Heading 'My Trips', subtitle 'Every adventure, in one place.' Primary top right '+ Create trip'. Tabs Upcoming (2), Drafts (1), Past (1). Spacious two-column travel card grid: Barcelona Apr 12–16, 2027 Upcoming with Mediterranean photo and Open trip; Rome May 8–11, 2027 Upcoming with Colosseum photo; Lisbon 'Dates not set' Draft with Continue planning. Cards show destination, dates, status, discreet three-dot menu. No shared traveler avatars. Clear card hierarchy and generous whitespace. Small 'Demo trips' badge. Bottom restrained tip 'Start with a destination. Build the rest as you go.'
```

### 07-trip-details

Prepared prompt:

```text
Use case: ui-mockup. Produce one polished desktop TravelMind web application screen, landscape 16:10, straight-on screenshot without browser/device frame. Reference image establishes original TravelMind mountain/sun logo, navy typography, teal primary actions, subtle aqua contours, white surfaces, gray borders and restrained rounded cards. Match that approved brand faithfully. Large readable typography, accessible contrast, clear hierarchy, practical spacing. No watermark. All travel data illustrative. No ratings/reviews invented as real claims. Use consistent application shell: narrow 210px white sidebar with TravelMind logo and Dashboard, Explore, My Trips, Saved Places, AI Guide, Settings navigation. Highlight current page only in pale teal. Top header has destination search and 'Alex Johnson' avatar with 'Demo traveler' subtitle. Content on very pale blue-gray canvas. TRIP DETAILS accessible from My Trips, My Trips active. Heading 'Barcelona', subline 'Spain · Apr 12–16, 2027', actions 'Edit trip' and 'Ask AI'. Horizontal day tabs Day 1 Apr 12, Day 2 Apr 13, Day 3 Apr 14, Day 4 Apr 15, Day 5 Apr 16. Day 1 selected. Main two-column workspace: left editable day itinerary with ordered stop cards Sagrada Familia 09:00 90 min, Park Güell 11:30 60 min, Lunch 13:00 60 min, Gothic Quarter 15:00 90 min. Each has thumbnail, visible edit and overflow actions, travel-time connector between stops, and '+ Add a place' below. Right large route map with matching numbered pins and teal path. Summary 'Illustrative route · 4.2 km walking' so it is clearly demo data. Destination-local time label. No sharing/export/weather. Keep normal manual controls prominent.
```

### 08-saved-places

Prepared prompt:

```text
Use case: ui-mockup. Produce one polished desktop TravelMind web application screen, landscape 16:10, straight-on screenshot without browser/device frame. Reference image establishes original TravelMind mountain/sun logo, navy typography, teal primary actions, subtle aqua contours, white surfaces, gray borders and restrained rounded cards. Match that approved brand faithfully. Large readable typography, accessible contrast, clear hierarchy, practical spacing. No watermark. All travel data illustrative. No ratings/reviews invented as real claims. Use consistent application shell: narrow 210px white sidebar with TravelMind logo and Dashboard, Explore, My Trips, Saved Places, AI Guide, Settings navigation. Highlight current page only in pale teal. Top header has destination search and 'Alex Johnson' avatar with 'Demo traveler' subtitle. Content on very pale blue-gray canvas. SAVED PLACES active. Heading 'Places worth keeping', subtitle 'Your favorites, ready for your next trip.' Search saved places field. Destination filter Barcelona, category All places, sort Recently saved. Attractive 3-column grid of 6 travel cards with Barcelona landmark photos: Sagrada Familia, Park Güell, Casa Batlló, Gothic Quarter, Barceloneta Beach, Montjuïc. Cards have filled heart save state, category, destination, 'View on map' and 'Add to trip'. No ratings or invented review counts. Clear selection toolbar example '2 selected' with 'Add to trip' action, two cards show selected state. Small 'Sample collection' badge. Preserve whitespace and image consistency.
```

### 09-ai-guide

Prepared prompt:

```text
Use case: ui-mockup. Produce one polished desktop TravelMind web application screen, landscape 16:10, straight-on screenshot without browser/device frame. Reference image establishes original TravelMind mountain/sun logo, navy typography, teal primary actions, subtle aqua contours, white surfaces, gray borders and restrained rounded cards. Match that approved brand faithfully. Large readable typography, accessible contrast, clear hierarchy, practical spacing. No watermark. All travel data illustrative. No ratings/reviews invented as real claims. Use consistent application shell: narrow 210px white sidebar with TravelMind logo and Dashboard, Explore, My Trips, Saved Places, AI Guide, Settings navigation. Highlight current page only in pale teal. Top header has destination search and 'Alex Johnson' avatar with 'Demo traveler' subtitle. Content on very pale blue-gray canvas. AI GUIDE active. Dedicated travel assistant page. Heading 'Your travel guide', subtitle 'Ideas grounded in your trip.' Compact context bar 'Barcelona · Day 1 · Relaxed pace'. Central conversation with user 'Find a local lunch spot near my last stop.' Assistant 'Here are two options near the Gothic Quarter. Choose one to preview it in your plan.' Two tasteful place suggestion cards with thumbnail, category, View on map, Preview addition. Right context sidebar 'Current day' listing Sagrada Familia 09:00 and Gothic Quarter 11:30, followed by change preview panel 'Proposed change' 'Add lunch at 13:00', clear 'Confirm change' and 'Cancel' buttons. This preview is not yet applied. Bottom text composer 'Ask about your trip...' send button; suggestion chips Find food, Reduce walking, Plan my day. Small 'Demo conversation' label. No microphone, no voice, no fabricated saved confirmation, no technical terms.
```

### 10-profile-settings

Prepared prompt:

```text
Use case: ui-mockup. Produce one polished desktop TravelMind web application screen, landscape 16:10, straight-on screenshot without browser/device frame. Reference image establishes original TravelMind mountain/sun logo, navy typography, teal primary actions, subtle aqua contours, white surfaces, gray borders and restrained rounded cards. Match that approved brand faithfully. Large readable typography, accessible contrast, clear hierarchy, practical spacing. No watermark. All travel data illustrative. No ratings/reviews invented as real claims. Use consistent application shell: narrow 210px white sidebar with TravelMind logo and Dashboard, Explore, My Trips, Saved Places, AI Guide, Settings navigation. Highlight current page only in pale teal. Top header has destination search and 'Alex Johnson' avatar with 'Demo traveler' subtitle. Content on very pale blue-gray canvas. SETTINGS active. Heading 'Profile & preferences', subtitle 'Make every plan feel more like you.' Clean two-column form with main column profile card: AJ avatar, Full name 'Alex Johnson', Email 'alex@example.com', small 'Demo profile' label. Travel preferences: interest selectable chips Architecture and Local food selected, History selected, Nature, Museums, Beaches unselected; travel style Relaxed/Balanced/Packed with Relaxed selected; budget Budget-friendly/Moderate/Flexible with Moderate selected; walking preference Less walking/Some walking/Happy to walk with Some walking selected. Right small summary card 'Your travel style' with explanation of preference effect, and Account section 'Sign out'. Clear bottom 'Save changes' primary and 'Cancel' secondary. No payment settings, no dark mode, no notifications settings, no social connection. Elegant spacing, real form labels, visible selection states.
```
