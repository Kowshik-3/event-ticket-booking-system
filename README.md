# Ticketbooth: Event Ticket Booking System

Ticketbooth is a full-stack event ticket booking app built for the Incubyte TDD kata. Customers register, browse upcoming events (concerts, conferences, sports, theatre, comedy, workshops), search and filter them, book 1–10 tickets, and cancel bookings before the event starts. Admins run the box office: they create, edit and delete events and add seats.

- **Backend:** Node.js + TypeScript, Express 5, SQLite in a file (better-sqlite3), zod validation, bcrypt password hashes, JWT auth.
- **Frontend:** React 19 + TypeScript single-page app, Tailwind CSS v4, React Router, built with Vite.
- **Tests:** Vitest in both parts, using Supertest for the HTTP API and React Testing Library with jsdom for the UI.

Primary journey: **log in → find an event → choose tickets → booking confirmed and seats reduced → it appears under "My bookings" → optionally cancel, which returns the seats.**

---

## Contents

1. [Features](#features)
2. [Prerequisites](#prerequisites)
3. [Setup and running locally](#setup-and-running-locally)
4. [Running the tests](#running-the-tests)
5. [Configuration](#configuration)
6. [API reference](#api-reference)
7. [How it works](#how-it-works)
8. [Project structure](#project-structure)
9. [Screenshots](#screenshots)
10. [Assumptions, limitations and deviations](#assumptions-limitations-and-deviations)
11. [Troubleshooting](#troubleshooting)
12. [My AI Usage](#my-ai-usage)

---

## Features

**Customers**
- Register and log in. Tokens expire after 8 hours, and an expired session logs you out automatically.
- The events dashboard lists upcoming events, soonest first. Each card shows the live seat count and warns "Only 2 seats left" when 10 or fewer remain.
- Search by text (name, venue or code), plus category chips, a date range and a price range. Typing is debounced and stale responses are ignored.
- The booking dialog has a ticket stepper (1 to the smaller of seats left and 10), shows the price breakdown, and confirms with a toast.
- The Book button is disabled with **Sold out** or **Already started**.
- "My bookings" is split into *Coming up* and *Past and cancelled*. Cancelling needs a second "Yes, cancel" click, and the seats go back on sale.

**Admins** (same login screen)
- "Manage events" table with an *Include past events* toggle.
- Create, edit (partial update; seat counts can't be edited here) and delete events. Delete asks for confirmation and warns that the event's bookings go too.
- "+ Seats" adds seats, which is also how a sold-out event is reopened.

**Business rules enforced by the API**
- Event codes are trimmed, upper-cased and unique (case-insensitive), backed by a database constraint.
- Tickets must be a whole number of at least 1 that doesn't exceed the seats left. Invalid requests never change the seat count.
- Events that have started can't be booked, and their bookings can't be cancelled.
- Every booking stores the user, event, tickets, the **unit price frozen at booking time**, the total, the booking time and a status (`confirmed` / `cancelled`).
- Only the user who made a booking can cancel it (admins included), only once, and only before the event starts.
- Booking and cancelling each run in one transaction with a guarded `UPDATE … WHERE seats_available >= n` (or `WHERE status = 'confirmed'`), so concurrent bookings can't oversell and a double cancel can't return seats twice.
- Money is stored as integer paise, so ₹1,499.50 × 3 = ₹4,498.50 exactly.

---

## Prerequisites

- **Node.js 20 or newer** (developed and tested on Node 26). `npm` comes with it.
- No database server is needed: SQLite runs inside the API process and stores data in `backend/data/ticketbooth.db`.

---

## Setup and running locally

You need two terminals: one for the API, one for the web app.

### 1. Backend (API on http://localhost:4000)

```powershell
cd backend
npm install
copy .env.example .env      # macOS/Linux: cp .env.example .env
```

Open `backend/.env` and set **`ADMIN_PASSWORD`** (8–128 characters) for the first admin account. `JWT_SECRET` can stay empty in development (a development-only fallback is used, with a warning), but it **must** be set when `NODE_ENV=production`.

```powershell
npm run seed     # creates the admin from ADMIN_EMAIL / ADMIN_PASSWORD and 7 sample events
npm run dev      # starts the API with auto-reload
```

The seed is safe to run more than once: an existing admin or event code is left alone. Sample event dates are relative to the day you run it.

### 2. Frontend (web app on http://localhost:5173)

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173. The Vite dev server proxies `/api` to the backend, so the browser only talks to one origin. Log in as the admin from your `.env`, or create a customer account with **Create an account**.

### Production build (optional)

```powershell
cd frontend
npm run build      # type-checks, then builds into frontend/dist
npm run preview    # serves the build on http://localhost:4173, still proxying /api
```

---

## Running the tests

```powershell
cd backend
npm test            # 144 tests
npm run coverage    # tests + coverage report (backend/coverage/index.html)
npm run typecheck
```

```powershell
cd frontend
npm test            # 56 tests
npm run coverage    # frontend/coverage/index.html
npm run build       # type-check + production build
```

**Test report:** [docs/test-report.md](docs/test-report.md) has the full verbose output and coverage tables of both suites.

| Suite | Files | Tests | Line coverage |
|---|---|---|---|
| Backend | 7 | 144 passed | 97.7 % |
| Frontend | 9 | 56 passed | 94.9 % |

Backend tests run the real Express app against a **real SQLite file** in a temp folder (one per test), with an injectable fake clock so tests can move time past an event's start. They cover every acceptance criterion in the spec, including the race scenario (three buyers, 5 seats, 2 each → exactly two succeed), rollback when storing a booking fails, and persistence across closing and reopening the database.

| Backend test file | Covers |
|---|---|
| `health.test.ts` | Health check |
| `auth.test.ts` | Register, login, JWT claims, 401/403 on every protected route, expired, forged and deleted-user tokens, role taken from the database |
| `events.test.ts` | Create, validation, unique codes, upcoming list, get, partial update, delete with cascade, add seats |
| `search.test.ts` | Every filter, AND combination, literal `%`/`_`, include past, range validation |
| `bookings.test.ts` | Booking rules, frozen price, paise totals, sold out, already started, concurrency, rollback |
| `myBookings.test.ts` | My bookings order and summary, cancellation rules, double cancel, ownership |
| `infrastructure.test.ts` | Persistence, DB constraints, 404 route, CORS, seed idempotency, config, helpers |

---

## Configuration

Backend variables (`backend/.env`, see [`backend/.env.example`](backend/.env.example)):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `DB_PATH` | `./data/ticketbooth.db` | SQLite file (created on first start) |
| `JWT_SECRET` | dev-only fallback | Token signing secret. **Required** when `NODE_ENV=production` |
| `JWT_EXPIRES_IN` | `8h` | Token lifetime |
| `CLIENT_ORIGIN` | `http://localhost:5173` | The only origin allowed by CORS |
| `ADMIN_EMAIL` | `admin@ticketbooth.test` | First admin, created by `npm run seed` |
| `ADMIN_PASSWORD` | — (required for seeding) | First admin's password |
| `ADMIN_NAME` | `Box Office` | First admin's display name |

Frontend (`frontend/.env`, optional): `VITE_API_PROXY`, where the dev server forwards `/api` (default `http://localhost:4000`).

---

## API reference

All bodies are JSON. Protected routes need `Authorization: Bearer <token>`. Errors look like `{ "error": "message", "details": [{ "field", "message" }] }`.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/health` | anyone | `{ "status": "ok" }` |
| POST | `/api/auth/register` | anyone | `{ name, email, password }` → 201 `{ token, user }` (always role `user`) |
| POST | `/api/auth/login` | anyone | `{ email, password }` → `{ token, user }` |
| GET | `/api/events` | logged in | Upcoming events, soonest first |
| GET | `/api/events/search` | logged in | `q`, `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice`, `includePast` |
| GET | `/api/events/:id` | logged in | One event |
| POST | `/api/events` | admin | Create → 201 |
| PUT | `/api/events/:id` | admin | Partial update of details (not seats) |
| DELETE | `/api/events/:id` | admin | Delete event and its bookings → 204 |
| POST | `/api/events/:id/book` | logged in | `{ "tickets": 2 }` → 201 booking |
| POST | `/api/events/:id/add-seats` | admin | `{ "seats": 50 }` → updated event |
| GET | `/api/bookings/me` | logged in | Caller's bookings, newest first, with event summary |
| POST | `/api/bookings/:id/cancel` | owner | Cancel → updated booking |

Main status codes: 400 validation (incl. invalid JSON and non-numeric ids), 401 not logged in or session invalid, 403 wrong role or not your booking, 404 unknown event/booking/route, 409 duplicate email or code, sold out, too few seats, already started, already cancelled, 500 generic message (details only in the server log).

Example:

```powershell
curl.exe -X POST http://localhost:4000/api/events/2/book -H "Authorization: Bearer <token>" -H "Content-Type: application/json" -d "{\"tickets\": 2}"
```

---

## How it works

Every request follows the same pipeline:

```
authenticate → check role → validate body/query (zod) → service (business rules) → repository (SQL) → presenter (paise → rupees)
```

- **`app.ts`** wires everything from its dependencies (database, clock, secret) with no globals, so each test builds its own app.
- **Repositories** hold all SQL, always with bound parameters. LIKE wildcards in search text are escaped.
- **Services** hold the rules and transactions. They depend on repository classes and a `Clock` interface, not on Express.
- **Auth middleware** re-loads the user from the database on every request, so a deleted account or a role change applies immediately. The database role, not the token's, decides permissions.
- **Frontend:** `api/` (typed fetch client and one function per endpoint), `auth/` (session in localStorage, context, route guard), `components/`, `pages/`, `admin/`, `lib/` (formatting, hooks). A 401 on an authenticated request clears the session, which sends the user back to the login screen.

---

## Project structure

```
backend/
  src/
    app.ts  server.ts  config.ts
    db/            connection + schema
    domain/        types, money (paise) and clock
    repositories/  all SQL
    services/      auth, events, bookings (business rules)
    routes/        handlers + zod schemas
    http/          auth middleware, errors, presenters, validation
    scripts/       seed.ts (CLI) + seedData.ts
  tests/           one file per feature + helpers.ts (test app, fake clock, sign-up helpers)
frontend/
  src/
    api/  auth/  components/  pages/  admin/  lib/  test/
docs/
  test-report.md
prompts/           AI chat history (see "My AI Usage")
```

---

## Screenshots

> **To do before submitting:** add screenshots to `docs/screenshots/` and link them here: login, events dashboard, booking dialog, My bookings, Manage events.

---

## Assumptions, limitations and deviations

- **No payments, e-tickets, emails, seat maps, waitlists or password reset**, as the spec's non-goals say. A booking reserves seats only.
- **Ticket limits:** the API accepts 1–1000 tickets per request. The UI caps one booking at 10.
- **Sold out vs started:** when an event is both, the card shows "Already started".
- **Dates:** stored and sent in UTC and shown in the browser's time zone. In the search API a bare `to` date covers the whole UTC day. The UI sends exact local-day boundaries instead.
- **Edit form:** only changed fields are sent. Changing an event's date re-checks that it is in the future. Editing other fields of a past event is allowed.
- **Seeding** needs `ADMIN_PASSWORD` in `.env`. Nothing secret is hard-coded.
- **Fonts** (Fraunces, IBM Plex Sans/Mono) load from Google Fonts, with system fallbacks when offline.
- **Not built:** the spec's optional N1 (a script that regenerates README screenshots).
- **Test counts** are higher than the spec's estimate (144 backend / 56 frontend versus 97 / 36).
- **Single process:** better-sqlite3 is synchronous, so one API process serializes writes. That is fine for this scale, and the guarded updates keep it correct even with several processes.
- **Node 25+ and tests:** newer Node versions define a global `localStorage` that hides jsdom's. `frontend/src/test/setup.ts` installs an in-memory Storage for tests. Real browsers are unaffected.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Red alert "Could not reach the server" in the web app | Start the API (`cd backend && npm run dev`) and reload. Check `VITE_API_PROXY` if you changed the port. |
| `npm run seed` says `ADMIN_PASSWORD must be 8-128 characters` | Set it in `backend/.env`. |
| `JWT_SECRET must be set when NODE_ENV=production` | Set a long random `JWT_SECRET` in `backend/.env`. |
| Everyone was logged out after restarting the API | You changed `JWT_SECRET`, so old tokens no longer verify. Log in again. |
| `better-sqlite3` fails to install | It ships prebuilt binaries for current Node versions. On an unusual platform, install build tools (Python + a C++ compiler) and run `npm install` again. |
| Start again with fresh data | Stop the API, delete `backend/data/`, then run `npm run seed`. |
| Port 4000 or 5173 is busy | Change `PORT` (and `VITE_API_PROXY` to match), or run Vite with `npm run dev -- --port 5174` (also update `CLIENT_ORIGIN`). |

---

## My AI Usage

> **Draft: review and complete in your own words before submitting.** The assessment asks for an honest account. The facts below describe how this codebase was produced; the reflection is yours to write.

**Tools used**
- **Claude Code** (Anthropic's coding agent, running the Claude Opus 5.5 model in the Claude desktop app).
- *(Add any other tools you used, e.g. the tool that produced the application specification in `specs.md`.)*

**How I used them**
- I gave Claude Code the kata brief (PDF) and a detailed application specification, and asked it to generate the complete application.
- Claude Code set up both projects, wrote the backend (schema, repositories, services, routes, validation, seed), the backend test suite, the React frontend and its tests, ran the type-checks, test suites and production build, started both servers, and clicked through the main journey (register → book the last 2 Derby seats → cancel) in a browser to check it end to end.
- When tests failed, it diagnosed and fixed them. Examples: tests that moved the fake clock past the 8-hour token lifetime needed a fresh login, and Node 26's built-in `localStorage` hid jsdom's in the frontend tests.
- *(Describe your own reviews, changes and decisions here.)*

**Reflection**
- *(Your reflection on how AI affected your workflow: what it sped up, what you had to check or correct, and what you would do differently.)*

**Commit history and co-authorship:** every commit made with AI assistance should end with a blank line and a trailer such as:

```
Co-authored-by: Claude <noreply@anthropic.com>
```

**Chat history:** export this Claude Code session unedited into the `prompts/` folder, as the assessment requires.
