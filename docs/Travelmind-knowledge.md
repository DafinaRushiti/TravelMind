# TravelMind

> Product direction update (2026-09-24): [planning-workflow.md](planning-workflow.md) defines the approved AI-guided journey and takes precedence over historical interaction descriptions below. The original brief is preserved; [PROJECT.md](PROJECT.md) and [phases.md](phases.md) track current implementation and remaining work.

> This file preserves the complete canonical product brief. For day-to-day work, use the focused documents indexed by `docs/PROJECT.md`, including the roadmap, architecture, engineering, deployment, implemented API, and architectural decision records. Create database documentation when Supabase schema work is implemented. When a focused document and this historical brief disagree about current repository state, `docs/PROJECT.md` is authoritative.

## AI-Powered Intelligent Travel Planner & Virtual Travel Guide

TravelMind is a modern web application for planning, organizing, exploring, and dynamically modifying trips.

The application combines traditional travel-planning features with AI, maps, real-world place data, routing, and natural-language interaction.

The goal is NOT to build a generic AI chatbot.

The goal is to build an intelligent travel assistant that understands:

- the user's destination
- saved places
- current trip
- available time
- location
- travel preferences
- walking limits
- interests
- itinerary
- distances between places

and can use this information to recommend places and modify the user's trip.

---

# 1. Core Product Idea

TravelMind should act as a personal digital travel guide.

Instead of users manually searching for places, checking maps, calculating distances, and organizing schedules across multiple applications, TravelMind combines these actions into one platform.

Example:

User says:

"I have only 6 hours in Rome. I like historical places and local food. I don't want to walk more than 5 km."

TravelMind should be able to:

1. Understand the request.
2. Find relevant real places.
3. Check their geographic locations.
4. Estimate walking distances.
5. Organize them logically.
6. Generate a schedule.
7. Display everything on the map.
8. Allow the user to modify the plan.
9. Save the final itinerary.

Example output:

10:00 - Colosseum
11:30 - Roman Forum
13:30 - Local restaurant
15:00 - Pantheon
16:00 - Piazza Navona

Total walking distance: ~4 km
Estimated finish: 16:50

The AI should not invent places or distances.

Real place information should come from external APIs.

---

# 2. Main Product Goals

TravelMind should help users:

- discover destinations
- explore interesting places
- view places on an interactive map
- save favorite places
- create trips
- organize trips by days
- organize places by time
- calculate distances between places
- generate itineraries
- receive personalized recommendations
- modify trips using natural language
- interact with an AI travel guide
- eventually interact with the AI using voice

The application should feel like:

Maps + Trip Planner + AI Travel Guide

inside one product.

---

# 3. Technology Stack

## Frontend

- React
- TypeScript
- Vite
- Tailwind CSS
- React Router
- TanStack Query

Avoid unnecessary frontend libraries.

Do not add a global state-management library unless the application actually requires it.

If global state becomes necessary later, Zustand can be considered.

---

## Backend

- Node.js
- TypeScript
- Express
- Zod
- dotenv

The backend is responsible for:

- secure API calls
- OpenRouter communication
- AI orchestration
- Mapbox server-side operations when necessary
- application business logic
- validation
- authorization
- itinerary generation logic

---

## Database & Authentication

Supabase

Use:

- PostgreSQL
- Supabase Auth
- Row Level Security
- Supabase Storage only if needed later

Supabase should handle user authentication.

---

## Maps and Places

Use Mapbox.

Primary Mapbox features:

- Mapbox GL JS
- Search / Search Box API
- Directions API
- Matrix API
- Optimization API where appropriate

Mapbox will be responsible for:

- displaying maps
- destination search
- place search
- coordinates
- routes
- walking/driving distance
- travel duration
- route visualization

---

## Artificial Intelligence

Use OpenRouter.

OpenRouter requests MUST happen through the backend.

Never expose the OpenRouter API key in the frontend.

AI capabilities should include:

- travel Q&A
- destination guidance
- personalized recommendations
- itinerary generation
- itinerary modification
- natural-language commands
- tool/function calling
- structured JSON output

---

# 4. High-Level Architecture

Architecture:

Frontend
    |
    | REST API
    v
Node.js / Express Backend
    |
    |-------------------------
    |           |            |
    v           v            v
Supabase    OpenRouter     Mapbox
Database       AI        Maps / Places
Auth                      Routing

More specifically:

React Frontend
    |
    v
TravelMind API
    |
    +--> Supabase
    |
    +--> OpenRouter
    |
    +--> Mapbox

Important:

The AI does not directly access the database.

The AI does not directly modify the application.

The backend controls what the AI is allowed to do.

---

# 5. Repository Structure

Use a simple monorepo-style structure.

travelmind/
|
|-- client/
|   |-- src/
|   |   |-- components/
|   |   |-- pages/
|   |   |-- features/
|   |   |-- hooks/
|   |   |-- services/
|   |   |-- types/
|   |   |-- utils/
|   |   |-- layouts/
|   |   `-- assets/
|   |
|   |-- public/
|   `-- package.json
|
|-- server/
|   |-- src/
|   |   |-- routes/
|   |   |-- controllers/
|   |   |-- services/
|   |   |-- middleware/
|   |   |-- schemas/
|   |   |-- types/
|   |   |-- utils/
|   |   `-- config/
|   |
|   `-- package.json
|
|-- PROJECT.md
|-- README.md
|-- .gitignore
`-- .env.example

Do not create unnecessary architectural layers.

Keep the project clean and understandable for a university diploma project.

---

# 6. Main Pages

The initial application should contain:

## Landing Page

Optional during early development.

Purpose:

- explain TravelMind
- show product features
- allow login/register

---

## Login

Fields:

- email
- password

---

## Register

Fields:

- name
- email
- password

---

## Dashboard

Main TravelMind interface.

Contains:

- sidebar
- top navigation/search
- destination information
- interactive map
- recommended places
- current trip
- today's plan
- AI Guide

---

## Explore

Allows users to:

- search destinations
- search places
- browse categories
- explore the map

Categories may include:

- Attractions
- Museums
- Restaurants
- Cafes
- Nature
- Parks
- Beaches
- Historical places
- Nightlife
- Shopping

---

## My Trips

Displays:

- upcoming trips
- past trips
- draft trips

Users can:

- create a trip
- open a trip
- edit a trip
- delete a trip

---

## Trip Details

Example:

Barcelona
12 April - 16 April

Day 1
Day 2
Day 3
Day 4

Each day contains itinerary items.

Example:

09:00 Sagrada Familia
12:30 Restaurant
15:00 Gothic Quarter
17:30 Bunkers del Carmel
20:00 Dinner

---

## Saved Places

Contains favorite places saved by the user.

Users can later add these places to a trip.

---

## AI Guide

The AI can exist as:

1. A right-side assistant inside the dashboard.
2. A dedicated AI Guide page for larger conversations.

The sidebar version should be the primary interaction during trip planning.

---

## Profile / Settings

Contains:

- user profile
- preferences
- travel interests
- walking preference
- travel style
- budget preference

---

# 7. UI Direction

The provided dashboard prototype should be used as visual inspiration.

The dashboard should contain three main areas:

LEFT:

Navigation sidebar.

CENTER:

Destination information.
Interactive map.
Recommended places.

RIGHT:

Current trip.
Today's plan.
AI Guide.

Conceptual layout:

--------------------------------------------------------
| Logo | Search Destination             | User Profile |
--------------------------------------------------------
|          |                             |              |
| Sidebar  | Destination                 | Today's Plan |
|          |                             |              |
| Dashboard| Interactive Map             | 09:00 Place  |
| Explore  |                             | 12:00 Place  |
| Trips    |                             | 15:00 Place  |
| Saved    |                             |              |
| AI Guide | Recommended Places          | AI Guide     |
|          |                             |              |
--------------------------------------------------------

The map should be one of the most important visual components.

Do not let decorative UI elements dominate the map.

---

# 8. Dashboard Destination Header

Example:

Barcelona
Spain

Optional information:

- weather
- number of things to do
- rating
- suggested trip duration

Initially these can use mock data.

Later they can come from APIs.

The destination header should not permanently take too much vertical space.

A future improvement can make it collapse when the user starts interacting with the map.

---

# 9. Map Interaction

The map is a central part of TravelMind.

Users should be able to:

- zoom
- pan
- view place markers
- select a place
- view a popup
- save a place
- add a place to a trip
- ask AI about a place

Example:

User clicks Park Güell.

Map opens:

Park Güell
Park
Rating

[Save]
[Add to Trip]
[Ask AI]

Selecting a recommended place should also select or focus the corresponding marker.

---

# 10. Recommended Places

Below the map show place cards.

Example card:

Sagrada Familia
4.8
Landmark
Gaudí's famous basilica.

Actions:

- Favorite
- View
- Add to Trip

Recommended places may initially use mock data.

Later they should come from Mapbox / external place data.

Eventually AI can personalize these results.

---

# 11. Database Design

Initial schema:

## profiles

id
full_name
avatar_url
travel_style
budget_preference
walking_preference
interests
created_at
updated_at

---

## trips

id
user_id
title
destination_name
destination_country
destination_lat
destination_lng
start_date
end_date
status
created_at
updated_at

Possible status values:

draft
upcoming
active
completed

---

## trip_days

id
trip_id
date
day_number
created_at

---

## trip_items

id
trip_day_id
external_place_id
place_name
latitude
longitude
category
position
start_time
duration_minutes
notes
created_at
updated_at

---

## favorites

id
user_id
external_place_id
place_name
latitude
longitude
category
metadata
created_at

---

## trip_members

id
trip_id
user_id
role
created_at

Possible roles:

owner
editor
viewer

Sharing can be implemented later.

---

## ai_conversations

id
user_id
trip_id
created_at
updated_at

---

## ai_messages

id
conversation_id
role
content
created_at

Roles:

user
assistant
system
tool

---

# 12. Supabase Security

Row Level Security must be enabled.

Users must only access data they are authorized to access.

Examples:

A user can access their own profile.

A user can access trips that belong to them.

Later:

A user may access trips shared with them through trip_members.

Never expose the Supabase service role key in the frontend.

Frontend may use the public anonymous key where appropriate.

Sensitive operations belong on the server.

---

# 13. Authentication Flow

Use Supabase Auth.

Initial authentication:

- register
- login
- logout
- persistent session
- protected routes

Do not implement social login initially.

Google login can be added later if useful.

---

# 14. Trip Planner

Trip planning must work WITHOUT AI before AI is implemented.

Core operations:

- create trip
- select destination
- set trip dates
- create trip days
- add place
- remove place
- move place between days
- reorder places
- set visit time
- set duration
- add notes

Example:

Barcelona

Day 1

09:00 Sagrada Familia
11:30 Park Güell
14:00 Lunch
16:00 Casa Batlló

The trip planner must be stable before AI functionality starts.

---

# 15. Drag and Drop

Trip items should eventually support drag and drop.

Users should be able to:

- reorder items within a day
- move items to another day

Do not prioritize this before basic itinerary CRUD works.

---

# 16. AI Guide Philosophy

The AI Guide must not simply be a chatbot.

Its purpose is to understand the TravelMind application state.

It may receive context such as:

- current destination
- current trip
- current day
- saved places
- itinerary
- user preferences
- location coordinates
- available time
- maximum walking distance

Example:

User:

"What should I do near the Gothic Quarter?"

The assistant should use relevant place data and return useful suggestions.

---

# 17. AI Tool Calling

The AI should eventually have controlled tools.

Possible tools:

searchPlaces()
getPlaceDetails()
getNearbyPlaces()
getTrip()
getTripDay()
getRoute()
getDistanceMatrix()
addPlaceToTrip()
removePlaceFromTrip()
movePlaceInTrip()
updateTripItem()
reorderTrip()
findRestaurantsNearby()

The AI can REQUEST these actions.

The backend validates and executes them.

The AI never gets unrestricted database access.

---

# 18. Example AI Interaction

User:

"Add a local restaurant near my last stop."

Flow:

User
 |
 v
AI Guide
 |
 v
OpenRouter determines tool call
 |
 v
getTrip()
 |
 v
Find last itinerary place
 |
 v
searchNearbyPlaces()
 |
 v
Mapbox results
 |
 v
AI chooses/recommends options
 |
 v
User confirms
 |
 v
addPlaceToTrip()
 |
 v
Database updated

For destructive or important changes, user confirmation should be considered.

---

# 19. AI Structured Outputs

AI itinerary generation should return structured data instead of plain text.

Example:

{
  "days": [
    {
      "day": 1,
      "items": [
        {
          "placeId": "place-123",
          "startTime": "09:00",
          "durationMinutes": 90
        },
        {
          "placeId": "place-456",
          "startTime": "11:30",
          "durationMinutes": 60
        }
      ]
    }
  ]
}

Use Zod validation before accepting AI-generated structured data.

Flow:

OpenRouter
    |
    v
Structured JSON
    |
    v
Zod Validation
    |
    v
Business validation
    |
    v
Save to database

Never blindly trust AI-generated JSON.

---

# 20. Automatic Itinerary Generation

Eventually users should be able to provide:

Destination
Trip duration
Available time
Interests
Budget
Walking preference
Saved places

Example:

"I have one day in Barcelona.
I like architecture and local food.
I don't want to walk more than 6 km."

TravelMind should produce an itinerary using:

- real places
- geographic distance
- available hours
- user interests
- estimated visit duration
- routing information

---

# 21. Route Optimization

AI should not calculate geographic distances itself.

Distances should come from Mapbox.

Example selected places:

Sagrada Familia
Park Güell
Casa Batlló
Gothic Quarter
Barceloneta

The backend should use routing/matrix data to estimate:

- walking distance
- travel duration
- efficient order

TravelMind can then optimize the itinerary.

The AI may reason about preferences.

Mapbox should calculate physical routes and distances.

---

# 22. Example Constraint

User:

"Don't make me walk more than 5 km."

TravelMind should:

1. Retrieve itinerary locations.
2. Calculate real walking distances.
3. Determine the total.
4. Reorder or remove places if necessary.
5. Generate a new itinerary.
6. Show the user what changed.

The LLM must NOT invent the walking distance.

---

# 23. Personalization

Do NOT build a custom machine-learning recommendation model for the initial diploma version.

Personalization can be achieved using user preferences.

Example profile:

{
  "interests": [
    "history",
    "food",
    "architecture"
  ],
  "travelStyle": "relaxed",
  "budget": "medium",
  "walkingPreference": "low",
  "foodPreferences": [
    "local"
  ]
}

The AI can use these preferences when generating recommendations.

This is sufficient for the initial personalization system.

---

# 24. AI Guide UI

The AI Guide should appear in the dashboard right panel.

Example conversation:

USER

"What should I do today near the old town?"

AI

"The Gothic Quarter has several places that match your interests."

Suggested places can appear as UI cards rather than only text.

Example:

Barcelona Cathedral

Historic attraction
10 min walking

[View on Map]
[Add to Trip]

This is preferred over long plain-text AI responses.

---

# 25. Suggested AI Prompts

Possible quick actions:

- Plan my day
- Find food nearby
- Hidden gems
- Evening activities
- Optimize my route
- Recommend places
- Make the day less busy
- Reduce walking
- Add local food
- Find something nearby

These can appear as suggestion buttons.

---

# 26. Voice Guide - Future Feature

Voice should NOT be part of the initial MVP.

First implement:

Text -> AI -> Text

Later:

Voice -> Speech-to-Text -> AI -> Text

Then:

Voice -> Speech-to-Text -> AI -> Text-to-Speech

Potential user experience:

User presses microphone.

"Where should I go next?"

TravelMind knows:

- current destination
- itinerary
- current time
- current or selected location
- user preferences

Then answers with voice.

---

# 27. Initial Text-to-Speech

A simple first version can use browser speech synthesis.

Later, a higher-quality external TTS provider may be integrated.

The voice architecture should remain separate from the core AI logic.

Concept:

Microphone
    |
Speech-to-Text
    |
AI Guide
    |
Response
    |
Text-to-Speech
    |
Speaker

Do not build this until the main AI Guide is working.

---

# 28. Future Current Location Feature

Eventually the browser may request the user's location.

Potential use cases:

"What's near me?"

"Find coffee near me."

"What should I visit next?"

"Find a restaurant within 10 minutes walking."

This is a later feature.

It is not required for the MVP.

---

# 29. Weather

Weather is a future feature.

It could eventually affect itinerary recommendations.

Example:

If rain is expected:

AI may prefer museums or indoor activities.

Do NOT prioritize weather integration initially.

UI may initially use mock weather data.

---

# 30. Sharing Trips

Users should eventually be able to share trips.

Possible roles:

Owner
Editor
Viewer

This is a later-stage feature.

Initial version only requires personal trips.

---

# 31. AI Safety and Reliability Rules

AI must never invent critical application data.

Do not trust the model for:

- exact geographic distances
- database IDs
- user permissions
- saved application state
- authentication
- route calculations

Use external systems for these.

AI is responsible for:

- understanding intent
- reasoning about preferences
- deciding which tools may help
- explaining recommendations
- generating itinerary structures

The backend is responsible for:

- validating actions
- retrieving real data
- saving data
- authentication
- permissions
- calculations

---

# 32. API Design

Suggested REST routes.

## Authentication

Supabase handles core authentication.

Backend may expose additional profile endpoints.

---

## User

GET /api/profile

PATCH /api/profile

---

## Trips

GET /api/trips

POST /api/trips

GET /api/trips/:tripId

PATCH /api/trips/:tripId

DELETE /api/trips/:tripId

---

## Trip Days

POST /api/trips/:tripId/days

PATCH /api/trip-days/:dayId

DELETE /api/trip-days/:dayId

---

## Trip Items

POST /api/trip-days/:dayId/items

PATCH /api/trip-items/:itemId

DELETE /api/trip-items/:itemId

POST /api/trip-days/:dayId/reorder

---

## Places

GET /api/places/search

GET /api/places/nearby

GET /api/places/:placeId

---

## Routes

POST /api/routes

POST /api/routes/matrix

POST /api/routes/optimize

---

## Favorites

GET /api/favorites

POST /api/favorites

DELETE /api/favorites/:favoriteId

---

## AI

POST /api/ai/chat

POST /api/ai/itinerary

POST /api/ai/optimize-trip

OpenRouter logic should live in the backend.

---

# 33. Environment Variables

Use `.env`.

Example server variables:

SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

OPENROUTER_API_KEY=

MAPBOX_ACCESS_TOKEN=

CLIENT_URL=

PORT=

Never commit real keys.

Provide `.env.example`.

---

# 34. UI Development Strategy

Do not connect all APIs immediately.

Build the interface using mock data first.

Development order:

1. App shell
2. Sidebar
3. Header
4. Dashboard layout
5. Destination card
6. Map placeholder
7. Recommended places
8. Today's plan
9. AI Guide UI
10. Responsive behavior

Only after the UI structure is stable should APIs replace mock data.

---

# 35. Recommended Place Interaction

When a user clicks a place card:

1. Focus corresponding map marker.
2. Zoom to the location.
3. Open place popup.
4. Show actions.

Actions:

Save

Add to Trip

Ask AI

Get Directions

---

# 36. Responsive Design

Desktop is the primary diploma/demo target.

However, basic responsive support is required.

On smaller screens:

- sidebar can collapse
- right panel can become a drawer or separate section
- map should remain usable
- cards can become horizontally scrollable

Do not spend excessive time on mobile before desktop functionality works.

---

# 37. MVP Definition

The first working MVP should contain:

Authentication

Destination search

Map

Place search

Place markers

Favorite places

Create trip

Trip days

Add place to itinerary

Remove place

Reorder itinerary

Simple AI chat

That is enough for the first complete version.

---

# 38. Phase 2 AI Features

After MVP:

AI destination guide

AI recommendations

AI itinerary generation

Structured outputs

AI tool calling

Trip modification using natural language

---

# 39. Phase 3 Intelligent Planning

Then add:

walking-distance calculations

route visualization

route optimization

user constraints

time-aware itinerary generation

preference-aware itinerary generation

---

# 40. Phase 4 Advanced Features

Possible later features:

Voice input

Text-to-speech

Current location

Weather

Trip sharing

Collaborative editing

AI chat history

Public itineraries

Trip export

PDF itinerary

Notifications

Dark mode

Google login

Do not implement these before core functionality is stable.

---

# 41. Development Roadmap

## Phase 0 - Planning

Create:

PROJECT.md
README.md
Database schema
Environment setup

---

## Phase 1 - Project Setup

Create React + TypeScript + Vite frontend.

Create Node.js + TypeScript + Express backend.

Install Tailwind.

Configure environment variables.

Create base folder structure.

Do not implement business features yet.

---

## Phase 2 - UI

Create the dashboard using mock data.

Components:

Sidebar
Header
DestinationHero
TravelMapPlaceholder
CategoryFilters
RecommendedPlaces
PlaceCard
TodayPlan
AIChatPanel

Focus on layout and reusable components.

---

## Phase 3 - Supabase

Create Supabase project.

Create database tables.

Configure authentication.

Configure Row Level Security.

Implement:

Register
Login
Logout
Protected routes
Profile

---

## Phase 4 - Trips

Implement:

Create trip
Edit trip
Delete trip
Trip days
Trip items
Notes
Times
Reordering

Everything must work without AI.

---

## Phase 5 - Mapbox

Replace map placeholder.

Implement:

Map
Destination search
POI search
Markers
Place popup
Map interactions

---

## Phase 6 - Routing

Implement:

Directions
Walking distance
Travel duration
Route visualization

---

## Phase 7 - AI Guide

Integrate OpenRouter.

Start with:

User -> backend -> OpenRouter -> answer

No tool calling initially.

AI Guide should understand basic destination context.

---

## Phase 8 - AI Structured Data

Add structured responses.

Implement Zod validation.

Create automatic itinerary generation.

---

## Phase 9 - AI Tools

Implement controlled tools:

searchPlaces
getTrip
getNearbyPlaces
calculateRoute
addPlace
removePlace
movePlace
updatePlace

---

## Phase 10 - Intelligent Itinerary

Combine:

AI
Mapbox routing
user preferences
saved places
available time

Implement commands such as:

"I only have 6 hours."

"Reduce walking."

"Add local food."

"Make tomorrow more relaxed."

"Add a restaurant near my last stop."

---

## Phase 11 - Polish

Responsive UI
Loading states
Error states
Empty states
Animations
Accessibility
Testing

---

## Phase 12 - Diploma Features

Add selected impressive demo features.

Potential candidates:

voice guide
weather-aware recommendations
trip sharing
PDF export

Only implement them if the core system is already stable.

---

# 42. UI Components

Potential component organization:

components/
    ui/
        Button
        Input
        Modal
        Dropdown
        Badge
        Card

features/
    auth/
    trips/
    places/
    map/
    favorites/
    ai/

layouts/
    DashboardLayout

pages/
    LoginPage
    RegisterPage
    DashboardPage
    ExplorePage
    TripsPage
    TripPage
    SavedPlacesPage
    AIPage
    SettingsPage

Keep domain logic inside features where possible.

---

# 43. Backend Organization

Example:

server/src/

config/
    env.ts
    supabase.ts

routes/
    trip.routes.ts
    place.routes.ts
    ai.routes.ts

controllers/
    trip.controller.ts
    place.controller.ts
    ai.controller.ts

services/
    trip.service.ts
    mapbox.service.ts
    openrouter.service.ts
    itinerary.service.ts

schemas/
    trip.schema.ts
    ai.schema.ts

middleware/
    auth.middleware.ts
    error.middleware.ts

Do not introduce repository patterns or dependency injection frameworks unless actually needed.

---

# 44. TypeScript Rules

Use TypeScript throughout the project.

Avoid `any` whenever reasonably possible.

Create shared and clear domain types.

Validate API input.

Do not assume external API responses are always valid.

---

# 45. Validation

Use Zod.

Validate:

- request body
- query parameters
- route parameters where appropriate
- AI structured responses

Database constraints should also protect important data.

---

# 46. Error Handling

Backend should have centralized error handling.

Frontend should display understandable messages.

Support:

loading
success
empty
error

states.

Do not silently fail.

---

# 47. Loading States

Examples:

Loading places...

Generating your itinerary...

Optimizing your route...

Searching nearby restaurants...

Use skeleton loaders where appropriate.

---

# 48. Important Product Principle

TravelMind should not feel like:

"ChatGPT with a map."

TravelMind should feel like:

"a real travel-planning application with an intelligent AI assistant built into it."

Most actions should still have normal UI controls.

AI is an additional interaction layer.

---

# 49. Important AI Principle

Users should be able to accomplish major actions BOTH manually and through AI.

Example:

Manual:

Add Place -> Choose Day -> Choose Time

AI:

"Add this to tomorrow around 14:00."

Both should ultimately trigger the same business logic.

This keeps the architecture clean.

---

# 50. Central Business Logic

AI should reuse existing services.

Example:

The normal UI calls:

tripService.addItem()

AI tool also calls:

tripService.addItem()

Do NOT create completely separate AI-only application logic.

The AI should sit on top of the existing system.

---

# 51. Example Final User Experience

User creates trip:

Barcelona
April 12-16

User saves:

Sagrada Familia
Park Güell
Gothic Quarter
Barceloneta

User asks:

"Create a relaxed first day. I want architecture, local food, and not more than 5 km walking."

TravelMind:

1. Gets saved places.
2. Searches relevant nearby places.
3. Calculates distances.
4. Creates itinerary.
5. Displays route.
6. Adds itinerary to Day 1.
7. Shows itinerary on map.

Then user says:

"Remove the beach and add Casa Batlló."

TravelMind modifies the trip.

This is the main vision of the product.

---

# 52. Diploma Positioning

The project should be described as:

TravelMind is an AI-powered intelligent travel planning platform that combines real-world geographic data, interactive maps, personalized recommendations, itinerary management, and natural-language interaction.

Unlike a simple chatbot, TravelMind connects the AI assistant to real travel-planning tools that allow it to search places, calculate routes, reason about user constraints, and dynamically modify travel plans.

---

# 53. What Makes The Project Interesting

The interesting technical components are:

Interactive map integration

Real-world place discovery

Distance and route calculations

Personalized recommendations

Natural-language trip modification

AI tool calling

Structured AI outputs

Route-aware itinerary planning

Application/database interaction through AI

Possible voice interaction

The diploma should focus on the integration and coordination of these technologies rather than claiming to develop a new foundational AI model.

---

# 54. Things We Are NOT Building Initially

Do NOT build:

custom machine-learning models

microservices

Docker infrastructure unless needed later

Kubernetes

Redis

complex caching systems

GraphQL

WebSockets

real-time collaboration

mobile application

voice system

advanced recommendation algorithms

complex admin dashboards

unless explicitly requested later.

Keep the project realistic.

---

# 55. Rules For Codex

Before implementing any task:

1. Read PROJECT.md.
2. Inspect the existing codebase.
3. Preserve the existing architecture.
4. Do not rewrite working code without a reason.
5. Implement only the requested feature.
6. Do not implement future roadmap features automatically.
7. Do not add unnecessary dependencies.
8. Use TypeScript.
9. Keep components reasonably small.
10. Reuse existing services and components.
11. Keep secrets on the server.
12. Validate external input.
13. Keep AI logic separate from UI components.
14. Keep Mapbox integration behind reusable services.
15. Never allow the AI to bypass backend authorization.
16. Prefer simple solutions over overengineering.
17. Ask before making a major architectural change.
18. Do not create placeholder functionality pretending to be complete.
19. Clearly identify anything still using mock data.
20. Update documentation when architecture changes.

---

# 56. Coding Style

Prefer:

clear naming

small reusable functions

simple architecture

explicit types

async/await

separation of UI and business logic

consistent error handling

Avoid:

giant React components

duplicated logic

business logic inside JSX

unnecessary abstractions

premature optimization

huge files

magic strings

hardcoded API keys

---

# 57. Initial Build Strategy

The project should be built incrementally.

Do NOT attempt to build the complete TravelMind application in one Codex task.

Each Codex task should normally implement one logical feature.

Example workflow:

Task 1:
Initialize project.

Task 2:
Create dashboard shell.

Task 3:
Create authentication.

Task 4:
Create database schema.

Task 5:
Create trip CRUD.

Task 6:
Integrate Mapbox.

Task 7:
Add place search.

Task 8:
Add itinerary planner.

Task 9:
Integrate OpenRouter.

Task 10:
Add AI tools.

Continue incrementally.

---

# 58. First Codex Task

After reading this PROJECT.md, the first implementation task should be:

Initialize the TravelMind project.

Requirements:

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- React Router
- TanStack Query

Backend:
- Node.js
- TypeScript
- Express
- Zod
- dotenv
- CORS

Create:

/client
/server

Create basic folder structure.

Create `.env.example`.

Create a basic Express health endpoint:

GET /api/health

Response:

{
  "status": "ok"
}

Create a minimal React application.

Do NOT implement:

Supabase
Mapbox
OpenRouter
authentication
database
trip logic
AI
place search

yet.

Do not add unnecessary packages.

After completing the setup:

- explain what was created
- provide commands for running client and server
- mention any decisions that were made

---

# 59. Second Codex Task

After the project setup is working:

Build the initial dashboard UI using mock data.

Use the TravelMind dashboard prototype as visual inspiration.

Implement:

Sidebar

Header

Destination hero

Map placeholder

Map category/filter controls

Recommended places section

Today's Plan panel

AI Guide panel

Use reusable React components.

Do not integrate Mapbox, Supabase, or OpenRouter yet.

Use local mock data.

Focus on layout, spacing, typography, responsive structure, and clean component architecture.

---

# 60. Final Vision

TravelMind should eventually allow a user to go from:

"I want to visit Barcelona."

to:

"I have 7 hours tomorrow, I like architecture and food, keep walking under 5 km and give me somewhere good for dinner."

and receive a real, editable, map-based travel plan.

The user should then be able to continue the conversation:

"Move lunch later."

"Remove this museum."

"Find something close to my hotel."

"Add a local restaurant."

"Make the day less busy."

TravelMind should update the actual itinerary rather than only responding with text.

That is the central product vision.

---

# 61. Testing Foundation

Jest testing must be included from the initial project setup.

Frontend testing:

- Jest
- React Testing Library
- jest-dom
- jsdom test environment

Backend integration testing:

- Jest
- Supertest
- test the Express application without opening a network port

Initial required tests:

- the React application renders its main TravelMind heading
- `GET /api/health` returns status `200` and `{ "status": "ok" }`

All future features should add or update focused tests where behavior changes. Tests must run from the monorepo root with `npm test`.

---

# 62. Git Workflow

TravelMind should be developed in small, reviewable increments.

Most completed tasks should follow this workflow:

1. Implement one logical feature or setup change.
2. Run the relevant Jest tests.
3. Run the relevant build and validation commands.
4. Review the changed files and ensure no secrets or generated artifacts are included.
5. Create a clear Git commit describing the completed increment.
6. Push the verified commit to the configured remote repository.

Do not commit broken or unverified work. Never commit `.env` files, API keys, credentials, or other secrets. Codex should only create commits or push changes when the user has requested or authorized those repository actions.

---

# 63. Monorepo Dependencies and Future Docker Strategy

TravelMind uses npm workspaces with `client` and `server` as workspace packages.

Dependency rules:

- Run `npm install` or `npm ci` from the repository root.
- Keep one root `package-lock.json` as the reproducible dependency lockfile for both workspaces.
- Each workspace must declare its own dependencies in its own `package.json`.
- npm may hoist compatible dependencies into the root `node_modules` directory.
- A workspace-level `node_modules` directory may still appear for version conflicts or tool-generated caches.
- `client/node_modules/.tmp` is TypeScript build cache output, not a separate client dependency installation.
- Do not manually move, duplicate, or commit any `node_modules` directory.

This hoisted development layout does not prevent Docker deployment. Docker images must install dependencies from the package manifests and lockfile rather than copying host `node_modules` directories.

When Docker is introduced:

1. Add a root `.dockerignore` that excludes every `node_modules`, `dist`, coverage output, Git metadata, logs, and local environment files.
2. Use the repository root as the Docker build context so the root `package.json`, root `package-lock.json`, and both workspace manifests are available to npm.
3. Use multi-stage builds.
4. Build the React client in a client build stage and serve only its generated static `dist` output in the final frontend image.
5. Build the TypeScript server in a server build stage and install or retain only the production dependencies required by the server in its final image.
6. Keep client and server images independently deployable even though their dependencies are managed by one monorepo lockfile.
7. Pass runtime secrets through the deployment platform or container environment; never bake `.env` files or secrets into an image.
8. Run Jest tests and production builds before producing deployable images.

Do not add Docker configuration until Docker deployment becomes an active project task. The current npm-workspaces structure is already compatible with that future setup.

---

# 64. Planned Production Deployment: Vercel and Google Cloud Run

The preferred production topology is:

```text
Browser
   |
   v
Vercel
React / Vite client
   |
   | HTTPS REST requests
   v
Google Cloud Run
Dockerized Express API
   |
   +--> Supabase
   +--> OpenRouter
   `--> Mapbox
```

This separation is intentional. The client is a static Vite application suited to Vercel, while the backend is a long-running HTTP API suited to a container service such as Cloud Run.

## Client deployment on Vercel

Connect the GitHub repository to a Vercel project and configure:

- Root Directory: `client`
- Framework preset: Vite
- Build command: `npm run build`
- Output directory: `dist`
- Production environment variable: `VITE_API_URL=https://<cloud-run-service-domain>`

Vite embeds `VITE_*` variables into the browser bundle during the build. They must contain only public client configuration. Never put Supabase service-role keys, OpenRouter keys, private Mapbox server tokens, or other secrets in a `VITE_*` variable.

Vercel preview deployments use different origins from the production deployment. Decide later whether the backend will allow selected preview origins or only the production client origin.

## Server deployment on Google Cloud Run

Create a server-only multi-stage Dockerfile when deployment work begins. The server container must:

- install dependencies reproducibly with `npm ci`
- compile TypeScript during its build stage
- contain only the server runtime output and production dependencies in its final stage
- start with the server production command
- listen on the port supplied through `process.env.PORT`
- accept traffic on `0.0.0.0`
- exclude source-control metadata, tests, local caches, host `node_modules`, and local `.env` files

Store the built image in Google Artifact Registry and deploy it as a Cloud Run service. The browser must be able to reach the API over HTTPS. If the Cloud Run service permits unauthenticated network invocation, application endpoints must still enforce Supabase authentication and authorization where required.

Cloud Run configuration should provide:

- `CLIENT_URL=https://<production-vercel-domain>`
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY` where required by the server
- `SUPABASE_SERVICE_ROLE_KEY` only when strictly necessary
- `OPENROUTER_API_KEY`
- `MAPBOX_ACCESS_TOKEN`

Sensitive values should be provided through Cloud Run configuration or Google Secret Manager, never built into the image.

## Cross-origin API rules

Before production deployment, replace unrestricted development CORS with an allowlist based on `CLIENT_URL`. At minimum, allow the production Vercel origin. Add preview origins only through an explicit, controlled rule.

CORS is a browser policy, not authentication. The API must continue to validate Supabase sessions, ownership, permissions, request data, and AI-requested actions on the server.

## Deployment workflow

1. Run `npm test` and `npm run build` at the monorepo root.
2. Deploy the server image to Artifact Registry and Cloud Run.
3. Obtain the stable Cloud Run HTTPS service URL or mapped API domain.
4. Set Vercel's `VITE_API_URL` to that backend URL.
5. Set the Cloud Run `CLIENT_URL` to the production Vercel domain.
6. Deploy the Vercel client.
7. Verify the health endpoint, CORS behavior, authentication, and an end-to-end client API request.
8. Promote only verified builds and keep rollback-capable image tags or digests.

The client and server remain independently deployable even though they live in one repository and share one npm lockfile.

Official platform references:

- Vercel monorepos: https://vercel.com/docs/monorepos
- Vercel Vite deployment: https://vercel.com/docs/frameworks/frontend/vite
- Cloud Run container builds: https://docs.cloud.google.com/run/docs/building/containers
- Cloud Run container deployment: https://docs.cloud.google.com/run/docs/deploying
- Cloud Run container contract: https://docs.cloud.google.com/run/docs/container-contract

# 65. Verified Architecture Follow-up (2026-09-22)

The original schema and integration descriptions above remain proposals. The following focused documents govern the implementation details added after review:

- [Architecture](architecture.md): database/time invariants, transactions, trip revisions, AI proposal confirmation, provider limits, and client/API state contracts.
- [ADR 0003](decisions/0003-user-scoped-database-access.md): Supabase handles authentication; Express preserves verified user identity for RLS. Administrative authorization is separate.
- [Migration workflow](migrations.md): all versioned SQL belongs in root `supabase/migrations/`; no migrations are implemented yet. See also [the Supabase directory guide](../supabase/README.md).
- [Place-data investigation](place-data.md): Mapbox permanent geocoding does not provide POIs; Search Box persistence needs a compatible arrangement. The proposed provider-derived fields in section 11 are provisional until this is resolved.
- [Deployment](deployment.md): CI, environment validation, migration rollout, recovery, and operational checks to implement before deployment.
- [Phases](phases.md): stable task IDs track this work in the relevant implementation phases. Research completion does not imply integrations or guarantees are implemented.

No new infrastructure or alternative place provider was selected during this review. `docs/database.md` will be created from actual schema work in Phase 3; this planning update does not claim a database already exists.
