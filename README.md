# Rovelo

AI-powered walking city guide that plans and adapts your route in any city.

> **Vibe-coded project.** Rovelo is built through *vibe coding*: most of the code is written
> together with an AI coding assistant (Claude), from my prompts, decisions and design.
> I define the product, the Figma design and the architecture, review every change and test
> each screen on a real phone before committing.

<p align="center">
  <img src="docs/screenshots/home.png" width="200" alt="Home: pick your time and interests" />
  <img src="docs/screenshots/rovi-chat.png" width="200" alt="Rovi, the AI guide, plans a walk" />
  <img src="docs/screenshots/your-route.png" width="200" alt="Your route" />
  <img src="docs/screenshots/place-story.png" width="200" alt="The story of a place" />
</p>
<p align="center">
  <img src="docs/screenshots/about-place.png" width="200" alt="About this place, from OpenStreetMap" />
  <img src="docs/screenshots/replan.png" width="200" alt="Replan with AI when you run late" />
  <img src="docs/screenshots/daily-suggestion.png" width="200" alt="Daily suggestion notification settings" />
</p>

## How it works
- Pick how much time you have and what interests you, or just ask **Rovi**, the AI guide
- A walking route is built from real OpenStreetMap places, along real streets
- Navigate live; if you run late, Rovi decides which stops to drop
- Open any place (or photograph a building) to get its story

## Features
- **Plan a walk:** 1h / 2h / 3h+, interests (architecture, history, coffee, parks, art, food),
  start from your GPS position or the city centre. Stops come from the places table
  (OpenStreetMap), walking times and the line on the map from OSRM (streets, not straight lines).
- **Rovi, the AI guide** (mascot button on Home): a chat that can search real places and plan
  walks for you, through tool calling. *“I want a coffee in the centre”* gives real cafés with
  buttons; *“Plan me an hour with some history”* gives a route you open with one tap.
- **Place story:** *Tell me* asks Rovi for the story of a place, written from the place's
  Wikipedia article (in your language when it exists) and its OpenStreetMap data. Rovi is told
  not to invent facts, and every story says where it comes from.
- **About this place:** a short description for every place, with no AI: the year it was built,
  architect, style, historic monument code, faith, opening hours, address, website (from OSM
  tags), and an icon for each kind of place.
- **Live navigation:** GPS position, *Stop X of N*, arrival and departure detection, progress kept
  when you leave the screen, and a demo mode that simulates the walk.
- **Replan with AI:** when you fall behind, Rovi picks which stops to drop (keeping the famous ones
  and the ones that match your interests) and explains why. If the AI is not reachable, a
  local algorithm does it.
- **Scan a building:** take a photo; Rovi looks at it and picks the building among the places
  around you, then opens its story.
- **Explore:** a map of the places around you, with filters (history, culture, faith, nature,
  food, city) and search by name.
- **Saved:** routes and places, synced to your account (guests keep them on the phone).
- **Daily suggestion:** an optional local notification at the time you choose, with an
  encouraging walk idea (a short walk, the weekend, your saved routes, *you haven't been out
  for 4 days*).
- **Accounts:** sign up / log in (JWT), guest mode, edit profile, delete account; the session
  survives starting the app while the server is down.
- **7 languages** (EN, RO, DE, FR, ES, IT, HU) and **light / dark** theme.

## How Rovi works
- The model is called from the **backend only**, through an OpenAI-compatible API (Gemini by
  default, from Google AI Studio). The API key lives in `backend/.env` and never reaches the app.
- Rovi gets tools (function calling) that run on our own data: `search_places` (the places
  table) and `plan_walk` (our route generator). The loop is model → tools → model, at most a few
  steps.
- Stories, replanning and building recognition are separate endpoints that give the model the
  facts first (Wikipedia, OSM tags, the places around you) and ask for JSON back; the server
  checks the answer before the app uses it.
- A list of fallback models (if one is busy, the next one answers), short timeouts and a
  per-IP rate limit keep it usable on the free tier.

## Tech stack
- **Mobile:** React Native with Expo (SDK 58), expo-router, TypeScript
  - react-native-maps, expo-location, expo-camera, expo-notifications, Reanimated, Lucide icons,
    i18next
- **Backend:** Spring Boot 4.1 (Java 21, Maven), REST API, JWT auth (HS256) + BCrypt
- **Database:** PostgreSQL 17 in Docker; places imported from OpenStreetMap (Geofabrik + osmium)
- **Walking routes:** OSRM (own container, with the public OSM server as fallback)
- **AI:** Gemini through an OpenAI-compatible API, with tool calling
- **Maps data:** OpenStreetMap, Wikipedia / Wikidata for stories

## Project structure
- `mobile/`: React Native app
  - `src/app/`: screens (expo-router): `(auth)`, `(tabs)` with Home · Route · Explore · Saved ·
    Profile, `assistant` (Rovi), `scan`
  - `src/components/`: UI building blocks, the route map, Rovi's mascot, *About this place*
  - `src/context/`: session (auth), city, route state (active route, walk progress, saved items)
  - `src/services/`: API client and calls (planner, walk, places, assistant, story, agent),
    daily suggestion
  - `src/i18n/`: translations
- `backend/`: Spring Boot server (see [`backend/README.md`](backend/README.md) for setup and
  endpoints)
  - `auth`, `user`, `route`, `place`: accounts and saved items
  - `planner`: places, route generation, Explore, the OpenStreetMap importer
  - `routing`: walking routes (OSRM)
  - `assistant`: Rovi (chat with tools, stories, replanning, building recognition)
- `docs/`: screenshots, use case diagram, Figma exports, app icon
- `start.sh` / `stop.sh`: run and stop the whole stack

## Run it
Everything (database, backend, Expo) starts with one script from the repo root:
```bash
./start.sh            # finds the laptop's IP, opens the firewall for the local network,
                      # starts PostgreSQL (+ OSRM) in Docker, the Spring Boot backend in the
                      # background (log: .run/backend.log) and Expo with the QR code
./stop.sh             # stops Expo, the backend and the containers, closes the firewall ports
```
Needs Docker, Maven, Node and `backend/.env` (copy `backend/.env.example`; for Rovi, add a
Gemini key in `AI_API_KEY`). A different network: `./start.sh 10.14.9.143`. First time: import
the places with `backend/scripts/import-places.sh` (details in `backend/README.md`).

Scan the QR code with **Expo Go** (Android / iOS). Demo account: `demo@rovelo.app` /
`rovelo123`, or *Continue as guest*. Far from Timișoara? Start a route and tap
*Simulate walk*.

## Design
UI prototype designed in Figma (the starting point; the app has grown since):

![Rovelo UI prototype](docs/Rovelo.png)

Dark theme:

<p align="center">
  <img src="docs/screenshots/rovi-chat-dark.png" width="200" alt="Rovi chat, dark theme" />
  <img src="docs/screenshots/place-story-dark.png" width="200" alt="Place story, dark theme" />
  <img src="docs/screenshots/replan-dark.png" width="200" alt="Replan, dark theme" />
</p>

## Status
Course project (PAAM, UPT).
- [x] Use case diagram and Figma prototype
- [x] Mobile app: all main screens, 7 languages, light / dark theme
- [x] Backend: auth (JWT), PostgreSQL, saved routes and places
- [x] Route generation from OpenStreetMap places, walking routes on streets (OSRM), Explore map
- [x] AI guide Rovi: chat with tools, place stories, replanning, building recognition
- [x] Daily suggestion notifications
- [ ] Social: share routes, *For you* / *Friends* feed
