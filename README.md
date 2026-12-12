# Ticketbooth: Event Ticket Booking System

Ticketbooth is a full-stack event ticket booking app built for the Incubyte TDD kata. Customers register, browse upcoming events (concerts, conferences, sports, theatre, comedy, workshops), search and filter them, book tickets (up to 10 per customer for each event), and cancel bookings before the event starts. Admins run the box office: they create, edit and delete events (only events with no bookings, so customers never lose their records) and add seats.

- **Backend:** Node.js + TypeScript, Express 5, SQLite in a file (better-sqlite3), zod validation, bcrypt password hashes, JWT auth.
- **Frontend:** React 19 + TypeScript single-page app, Tailwind CSS v4, React Router, built with Vite.
- **Tests:** Vitest in both parts, using Supertest for the HTTP API and React Testing Library with jsdom for the UI.

Primary journey: **log in → find an event → choose tickets → booking confirmed and seats reduced → it appears under "My bookings" → optionally cancel, which returns the seats.**

---

## Contents

1. [Features](#features)
2. [Prerequisites](#prerequisites)
3. [Setup and running locally](#setup-and-running-locally)
4. [Production](#production)
5. [Running the tests](#running-the-tests)
6. [Configuration](#configuration)
7. [API reference](#api-reference)
8. [How it works](#how-it-works)
9. [Project structure](#project-structure)
10. [Screenshots](#screenshots)
11. [Assumptions, limitations and deviations](#assumptions-limitations-and-deviations)
12. [Troubleshooting](#troubleshooting)
13. [My AI Usage](#my-ai-usage)

---

## Features

**Customers**
- Register and log in. Sessions expire after 8 hours, and an expired session logs you out automatically. **Log out** ends the session on the server too, so the old login can't be reused. The login is kept in an HttpOnly cookie that page scripts can't read ([details](#sessions-csrf-and-security-headers)).
- The events dashboard lists upcoming events, soonest first. Each card shows the live seat count and warns "Only 2 seats left" when 10 or fewer remain.
- Search by text (name, venue or code), plus category chips, a date range and a price range. Typing is debounced and stale responses are ignored.
- The booking dialog has a ticket stepper (1 to the smaller of seats left and 10), shows the price breakdown, and confirms with a toast.
- The Book button is disabled with **Sold out** or **Already started**.
- "My bookings" is split into *Coming up* and *Past and cancelled*. Cancelling needs a second "Yes, cancel" click, and the seats go back on sale.

**Admins** (same login screen)
- "Manage events" table with an *Include past events* toggle.
- Create, edit (partial update; seat counts can't be edited here) and delete events. Delete first checks the event's bookings: an event with any booking, confirmed or cancelled, can't be deleted, and the dialog says how many bookings it has. An event with no bookings is deleted after confirmation.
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

- **Node.js 20.19+ or 22.12+** (any later version works; developed and tested on Node 26). `npm` comes with it. The frontend's build tool (Vite 7) needs those versions; the backend alone runs on any Node 20. **Node 18 is not supported**: it reached end of life in April 2025, and better-sqlite3 and Vite no longer support it.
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

Open `backend/.env` and set **`ADMIN_PASSWORD`** (8–128 characters) for the first admin account. `JWT_SECRET` can stay empty in development (a development-only fallback is used, with a warning). In production it **must** be at least 32 random characters: see [Production](#production).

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

To try the frontend's production bundle locally, `npm run build` then `npm run preview` in `frontend/` serves it on http://localhost:4173, still proxying `/api`. This is only a local preview: for a real deployment, see [Production](#production).

---

## Production

In production the API is compiled to plain JavaScript and run with `node`: no `tsx` or other dev tools at runtime. The recommended setup is **one process on one origin**: the API also serves the built frontend, so no CORS or proxy configuration is needed.

### 1. Build

```powershell
cd frontend
npm ci
npm run build                 # type-checks, then writes frontend/dist

cd ..\backend
npm ci
npm run build                 # type-checks, then writes backend/dist (server.js, scripts/seed.js)
```

On the server you can then reinstall the backend with runtime dependencies only: `npm ci --omit=dev`. `frontend/node_modules` isn't needed at runtime.

### 2. Configure

Create `backend/.env` from [`backend/.env.example`](backend/.env.example), or set real environment variables (they take precedence over `.env`). The minimum:

```dotenv
JWT_SECRET=<at least 32 random characters>
STATIC_DIR=../frontend/dist
DB_PATH=./data/ticketbooth.db
PORT=4000
```

Generate a secret with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**The production server refuses to start** (exit code 1, with a message saying why) when `JWT_SECRET` is missing, shorter than 32 characters, or equal to the development fallback, or when `STATIC_DIR` has no `index.html`. These checks are built into the compiled server and apply **whatever `NODE_ENV` is set to**, including `development`. The development fallback secret only exists for `npm run dev` (the TypeScript sources), never for `npm start`.

### 3. Seed and start

Run these from the `backend` folder: relative paths such as `DB_PATH` and `STATIC_DIR` are resolved from the current folder.

```powershell
npm run seed:prod   # first deploy only: creates the admin (ADMIN_EMAIL / ADMIN_PASSWORD) and sample events
npm start           # node dist/server.js
```

Open `http://<host>:4000`. Hashed files under `/assets` are cached for a year. `index.html` is never cached, so a new deploy shows up on the next page load. Any non-`/api` page path (for example `/bookings`) returns the app, so deep links and reloads work.

### Alternative: reverse proxy

To serve `frontend/dist` from nginx, Caddy or a CDN instead, leave `STATIC_DIR` unset. The API then serves only `/api`. Configure the proxy to:

- forward `/api/*` to the API (for example `http://127.0.0.1:4000`), keeping the `/api` prefix;
- serve `frontend/dist` for everything else, falling back to `index.html` for unknown paths;
- terminate HTTPS.

**The web app and `/api` must share one origin** (same scheme, host and port), as in this layout: the browser only ever calls `/api` on the page's own origin. The login cookies are `SameSite=Strict` and host-only, CORS never allows credentials, and the page reads the CSRF cookie, so a web app on `app.example.com` calling an API on `api.example.com` would not stay logged in. Put both behind one hostname, with the proxy forwarding `/api`. `CLIENT_ORIGIN` is not needed for this ([what it's for](#cors-and-deployments)).

Set `TRUST_PROXY` to the proxy's address: `loopback` when it runs on the same machine, or its IP or subnet, such as `10.0.0.0/8`, or `uniquelocal` for any private network address (several, comma-separated). Otherwise the API sees every visitor as the proxy's address, and the [login limits](#login-and-registration-limits) treat them all as one client.

The API only believes the `X-Forwarded-For` header when the connection really comes from one of those addresses. A client that reaches the API directly can't fake its address, even with `TRUST_PROXY` set. For that reason `TRUST_PROXY=true` and hop counts such as `TRUST_PROXY=1` are refused at startup: with those, Express believes the header from anyone who can connect. Leave `TRUST_PROXY` unset when nothing sits in front of the API.

### Production checklist

- Serve over **HTTPS** (via a proxy or load balancer). The login cookie is marked `Secure` in production, so browsers only send it over HTTPS (and `localhost`), and the API sends HSTS. Plain-HTTP-only testing needs `COOKIE_SECURE=false`.
- Keep `backend/.env` and the `data/` folder out of version control and readable only by the service account.
- Schedule `npm run backup:prod` (see [Database: migrations, backups and restore](#database-migrations-backups-and-restore)) and keep copies off the server. Don't copy the `.db` file by hand while the API is running: it misses data still in the `-wal` file. Run **one** API process: SQLite lives in a single file.
- Changing `JWT_SECRET` logs everyone out.
- Behind a reverse proxy or load balancer, set `TRUST_PROXY` to its address (for example `loopback`) so login limits apply per visitor, not to everyone at once.
- Point your load balancer or uptime monitor at `GET /api/health`. It returns 503 when the database can't be queried.

### Database: migrations, backups and restore

Use `npm run <script>` in development, or the `:prod` variant (for example `npm run backup:prod`) with the compiled build. Run them from the `backend` folder. They use `DB_PATH` and don't need `JWT_SECRET`.

**Migrations.** The schema version is stored in the database itself (SQLite's `PRAGMA user_version`), and the server applies any pending migrations on startup. Each migration runs in its own transaction together with its version bump, so it's applied completely or not at all, and running it again does nothing. Databases created before migrations existed are at version 0 and adopt version 1 (the original schema) with no change to their data. The server refuses to start on a database that's newer than the code, rather than risk damaging it.

```powershell
npm run migrate -- --status   # show the schema version, change nothing
npm run migrate               # apply pending migrations now (also happens on startup)
```

**Backups.** `npm run backup` uses SQLite's online backup API, so it's safe while the server is running. The copy is a single self-contained file that passes `PRAGMA integrity_check` before it's kept. By default it's written to `backups/ticketbooth-<timestamp>.db`; set `BACKUP_DIR` or pass a file name to change that. It never overwrites an existing file.

```powershell
npm run backup                          # backups/ticketbooth-2026-12-12T10-15-02-120Z.db
npm run backup -- D:\safe\before-v2.db  # explicit file
```

**Restore.** Stop the API first.

```powershell
npm run restore -- backups\ticketbooth-2026-12-12T10-15-02-120Z.db        # checks the backup, changes nothing
npm run restore -- backups\ticketbooth-2026-12-12T10-15-02-120Z.db --yes  # replaces DB_PATH
```

Restore first checks that the file is an intact Ticketbooth database that isn't newer than the code. It then saves the current database as `<db>.pre-restore-<timestamp>`, replaces the database (removing stale `-wal` and `-shm` files) and runs migrations, so an older backup is upgraded. If anything fails before the replacement, the current database is left as it was.

**Adding a schema change.** Append a migration to `backend/src/db/migrations.ts` with the next version number. Never edit a migration that has already shipped (that includes `schema.ts`, which is migration 1). Add a test that runs it against a database with existing data. Then deploy as usual: the server migrates on startup. Run `npm run backup:prod` first so there's a copy from before the change.

### Login and registration limits

Login and registration are rate-limited, in memory, to stop password guessing and mass sign-ups:

| What | Limit | Counts |
| --- | --- | --- |
| Failed logins for one email from one address | 5 per 15 minutes | Wrong password or unknown email. A successful login clears them. |
| Failed logins from one address, any email | 30 per 15 minutes | Same. Successful logins never count, so a busy office or campus network isn't blocked. |
| Registrations from one address | 20 per hour | Every attempt that passes form validation, including "email already registered". |

Past a limit the API answers `429` with a `Retry-After` header and `{ "error": "Too many failed login attempts. Please wait and try again in 12 minutes.", "retryAfterSeconds": 720 }`, and the login or registration form shows that message. While an account is locked even the right password gets `429`, otherwise guessing could continue. Someone guessing from elsewhere can't lock the real user out: the account limit is per email *and* address. Malformed requests are rejected before they reach the password check and don't count.

The counters live in the API process (the app runs as one process, see above) and reset when it restarts. Behind a reverse proxy, set `TRUST_PROXY` to its address so each visitor is counted separately. A client connecting directly can't dodge the limits with a forged `X-Forwarded-For` header ([details](#alternative-reverse-proxy)).

Password hashing (bcrypt, cost 10, about 0.1 s per hash) runs on worker threads, so a burst of logins doesn't stall other requests. Existing password hashes keep working.

### Sessions, CSRF and security headers

**Where the login lives.** The web app never stores the token itself. Login and registration set two cookies:

| Cookie | Holds | Flags | Why |
| --- | --- | --- | --- |
| `tb_session` (`__Host-tb_session` over HTTPS) | the signed JWT | `HttpOnly`, `SameSite=Strict`, `Path=/`, no `Domain`, `Secure` in production, expires with the token | Page scripts can't read it, so a cross-site scripting (XSS) bug can't steal the login. Other sites can't make the browser send it. |
| `tb_csrf` (`__Host-tb_csrf` over HTTPS) | a random CSRF token (32 bytes) that is also a signed claim inside the JWT | readable by the page, `SameSite=Strict`, `Path=/`, no `Domain`, `Secure` in production | The app sends it back in an `X-CSRF-Token` header on every change. |

The JWT is never in a response body the web app receives: login and registration return only `{ user, csrfToken }`, so even a script injected into the page can't read the token and use it elsewhere.

In production (`COOKIE_SECURE` on) the names carry the `__Host-` prefix. Browsers only accept such a cookie when it is `Secure`, host-only and `Path=/`, so a neighbouring subdomain (`evil.example.com`) can't plant or overwrite this site's session or CSRF cookie. The API then ignores unprefixed cookies. Plain-HTTP development can't use the prefix (it needs `Secure`), so the bare names are used there.

`localStorage` keeps only the signed-in user's name, email and role, so a reload shows the right screens at once. That isn't a credential. On start-up the app confirms it with `GET /api/auth/me`, so an expired or logged-out session goes straight back to the login screen, and a role change is picked up. A token saved in `localStorage` by an older version is deleted on first load.

**CSRF.** Every request that changes something (booking, cancelling, creating, editing or deleting events, adding seats, logging out) and is authenticated by the cookie must carry `X-CSRF-Token` equal to the session's signed claim. Otherwise it gets `403` "Security check failed…" and nothing changes. Another site can't read the token, and a cookie planted by a neighbouring subdomain doesn't help, because the header must match the claim inside the signed JWT. `SameSite=Strict` is a second layer. Reads (GET) don't need the header. Login and registration can't be forged cross-site either (signing a visitor in to an attacker's account): they accept only `application/json` bodies, which an HTML form can't send, and a script on another site can't send them without CORS permission. Form-encoded, multipart and `text/plain` bodies get `400` and no cookie.

**Logout.** `POST /api/auth/logout` revokes the token on the server: its unique id (`jti`) is stored in the `revoked_tokens` table (migration 3) until the token would have expired anyway, then pruned. The cookies are cleared too. From then on that token is refused everywhere, even if it had been copied, and even after a restart. Only that session ends: the same user's logins on other devices keep working. Tokens issued before this change (without a `jti`) are refused, so everyone logs in once after upgrading.

**API clients** (scripts, `curl`, other servers) get a token from `POST /api/auth/token` with the same email and password. It returns `{ token, tokenType: "Bearer", expiresAt, user }` and sets no cookies. Send the token as `Authorization: Bearer <token>`. Browsers never add that header by themselves, so Bearer requests need no CSRF token. `/token` shares the login limits with `/login`, so using both doesn't double anyone's guesses, and `POST /api/auth/logout` with the Bearer header revokes the token. The web app never calls `/token`.

#### CORS and deployments

| Deployment | Works? | What to set |
| --- | --- | --- |
| Production, one origin: the API serves the app (`STATIC_DIR`) | Yes | Nothing. `CLIENT_ORIGIN` is unset by default in production, so no CORS headers are sent; same-origin requests don't need them. |
| Production, one origin behind a reverse proxy that serves `frontend/dist` and forwards `/api` | Yes | `TRUST_PROXY`, HTTPS on the proxy. No `CLIENT_ORIGIN`. |
| Development: Vite on 5173 forwarding `/api` to 4000 | Yes | Nothing. The browser only talks to 5173, so cookies and CSRF behave as in production (without `Secure`). |
| Web app and API on different origins (`app.example.com` + `api.example.com`) | No, by design | Use one origin (above). The session cookies are never offered cross-origin. |
| Your own browser app on another origin calling the API with Bearer tokens | Yes | `CLIENT_ORIGIN=https://that-app.example.com`. It may call the API with `Authorization: Bearer` (tokens from `/token`), never with cookies: CORS never allows credentials. |

`CLIENT_ORIGIN` must be an exact origin: `https://app.example.com`, without a path or trailing slash (that would never match the browser's `Origin` header), and `*` is refused. Invalid values stop the server at startup with a message saying what to use instead. `false` or `none` turn CORS off; that is the production default. In development it defaults to `http://localhost:5173`, which is harmless (no credentials) and not needed by the app itself. Older copies of `.env.example` set `CLIENT_ORIGIN=http://localhost:5173`; in production the server now prints a warning when it sees a localhost origin, so delete that line from `backend/.env`.

**Security headers**, on every response from the API (no extra dependency):

| Header | Value |
| --- | --- |
| `Content-Security-Policy` (pages) | `default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`. Only the app's own script files run: no inline scripts and no `eval`, so injected markup can't run code. |
| `Content-Security-Policy` (`/api`) | `default-src 'none'; frame-ancestors 'none'` |
| `Strict-Transport-Security` | `max-age=15552000` (180 days), only when `COOKIE_SECURE` is on (production) |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` (no clickjacking, also covered by `frame-ancestors`) |
| `Referrer-Policy` | `no-referrer` |
| `Cross-Origin-Opener-Policy` / `Cross-Origin-Resource-Policy` | `same-origin` |
| `Permissions-Policy` | camera, microphone, geolocation, payment and USB off |
| `Cache-Control` (`/api`) | `no-store`, so bookings and profiles don't sit in caches |

The page CSP applies where the API serves the built frontend (`STATIC_DIR`). The Vite dev server (`npm run dev`, port 5173) doesn't send it, because hot reloading needs inline scripts. Behind your own reverse proxy that serves `frontend/dist`, add the same `Content-Security-Policy` there. React escapes everything it renders, and the app uses no `dangerouslySetInnerHTML` or `eval`.

### Validation errors

Invalid requests get a 400 that lists **every** problem at once: `{ "error": "Invalid request - name: is required; price: must be at least 0", "details": [{ "field": "name", "message": "is required" }, …] }`. This applies to creating and editing events, registering, booking and searching.

- **Business rules** are reported together too. Creating or editing an event with a past date *and* a taken code returns one 400 with both fields. Either problem alone keeps its usual answer, so existing clients see no change: 409 "Event code … is already in use" with a `code` detail, or 400 for the past date.
- **A taken email at registration** is still 409 "That email is already registered", now with an `email` field detail.
- **Unexpected server errors** (500) never carry `details` or internals, so they can't be mistaken for validation errors.

The web forms check the same rules before sending, so most mistakes are caught without a round trip, and they show every problem at once under its field. The event form covers lengths, a date in the future, price limits and decimals, and seat limits; the registration form covers name, email and password. Errors from the API are placed under their fields with readable wording ("Code is already in use", "Price must be at least 0"). A detail for a field the form doesn't have also shows the overall message. Editing a field clears only that field's error, so several can be fixed before saving again.

### Session consistency

The web app follows the server's view of the session:

- **Re-checks with `GET /api/auth/me`:** on start-up, when the tab comes back into view (at most every 30 seconds), and whenever the server answers 403 while signed in. This picks up a changed name or role. The server reads the role from the database on every request, so removed admin rights stop working at once. The admin page then sends the user to the events page with a note.
- **When the session ends:** if it expired, was revoked, or the account was deleted, any request gets a 401. The app forgets the user and opens the login page, which says "Your session has ended: it expired or was signed out on the server. Please log in again." After logging in, the user returns to the page they were on. Logging out on purpose shows no such message, and being offline keeps the user signed in.
- **Other tabs:** they share the remembered profile (localStorage) and the HttpOnly cookie. Logging in, logging out or switching account in one tab is followed in the others straight away, through the browser's `storage` event. A tab that was logged out elsewhere says "You were logged out in another tab."
- **Security is unchanged:** only the user's profile is stored in localStorage, never a token. TB-17's cookies and token revocation are as before.

### Search filters

The Events page checks its filters before searching and shows every problem at once, under each field: a price that isn't a number, a negative price or one above ₹10,00,000, a max price below the min price, and an end date before the start date. Invalid filters are never sent to the API, and the results on screen stay until the filters are fixed. If a search fails, the earlier results stay visible, marked "Showing the results from before this search", next to the error and **Try again**. **Clear filters** restores the complete list. The API applies the same rules (`GET /api/events/search` returns 400 with field details).

The filters are kept in the address, e.g. `/?q=derby&category=sports&from=2031-01-01&maxPrice=500`, so reloading the page, sharing the link and the browser's Back and Forward buttons all show the same search. A shared link opened while logged out comes back to the same filters after logging in. Typing a search updates the address once per pause, and refining the text replaces the history entry instead of adding one per pause. Other filter changes each add one entry, so Back steps through them. Only filter values ever go in the address (never names, emails, tokens or ids). Parameters read from the address are treated as untrusted:

- unknown parameters are ignored and removed
- text is trimmed and cut to 120 characters
- an unknown category, a malformed date or an invalid price is dropped
- for a repeated parameter, only the first value counts

Invalid filters typed on the page never reach the address.

### Seat availability in the booking dialog

The events list can be out of date by the time a customer books, because others book too. The booking dialog therefore works from the server's latest numbers:

- **When it opens**, it fetches the event (`GET /api/events/:id`: seats and price) and the customer's own bookings, and shows "Checking the latest availability…". **Confirm booking** waits for this check, which usually takes a moment. The card behind the dialog is updated with the fresh numbers.
- **Quantity:** always from 1 up to the smallest of the seats left, 10 per booking, and what the customer may still add for the event (10 minus the tickets they already hold, e.g. "5 left in total. You have 3 tickets for this event, so you can add up to 7 more"). A typed value outside that range can't be submitted.
- **Can't be booked:** sold out, already started, deleted, or the customer already holds 10 tickets. The dialog says why and shows no quantity and no Confirm button, only **Back to events**.
- **Price:** the total uses the latest price. If it changed since the list was loaded, the dialog says so.
- **On a 409** (someone else got the seats first, or the customer's limit was reached in another tab), the dialog shows the server's reason, fetches the numbers again, and lowers the selection if needed: "Only 1 seat left for this event. We've changed your selection to 1. Check it and confirm again." When the last seat is gone it shows "This event is sold out" and booking is no longer possible. The per-customer 409 carries its numbers (`limit`), which the dialog uses even if My bookings can't be fetched.
- **If the check fails**, the dialog says the numbers may be out of date and offers **Check again**. Booking still works: the server enforces every rule and will say if the seats have gone.
- **When it closes**, the events list is reloaded.
- **Confirm** sends one request at a time: double clicks and Enter while booking are ignored. TB-05's Idempotency-Key protection is unchanged, and a 409 clears the key, so the next attempt is a new request.

The server is what keeps this safe under real concurrency: every booking takes its seats with a guarded `UPDATE` inside one transaction, so seats are never oversold. `bookingRetryConcurrency.test.ts` races 6 customers in separate processes for the last seat: one gets it, the others are told it's sold out.

### When something goes wrong: messages, Retry and duplicate protection

The web app turns every failed request into a short message meant for customers, never a raw status code, proxy error page or server detail:

| What happened | What the user sees |
| --- | --- |
| No connection, or the API isn't running | "We couldn't reach Ticketbooth. Check your internet connection and try again." |
| A proxy answers instead of the API (502/503/504, or the Vite dev proxy's empty 500 when the API is down), or `/api` returns a page instead of JSON | "Ticketbooth is temporarily unavailable. Please try again in a moment." |
| No answer within 20 seconds | "Ticketbooth is taking too long to respond. Please try again in a moment." |
| An unexpected server error (500) | "Something went wrong on our side. Please try again in a moment." plus *Reference: 6f1c2a9b*, the first part of the request id, to match the [server log](#logs-and-request-ids) |
| The API refuses the request (4xx), e.g. sold out, too many tickets, validation | The API's own message, which is written for users ("Only 2 seats left for this event") |
| A bug in the page itself | The page's own message ("We couldn't load events. Please try again."), never the error's text |

**Retry.** The Events, My bookings and Manage events pages show a **Try again** button when loading fails, as does the booking check in the delete dialog. Loading is always safe to repeat. A failed first load shows only the message and Try again, never "No tickets yet" or "No events yet". A failed refresh, for example right after a booking, keeps the list that's already on screen. Nothing is ever retried automatically.

**Actions are never repeated by accident.** When an action fails in a way where the server may still have done it (no connection, timeout, 5xx), the app says so and makes repeating it safe:

- **Booking:** each booking attempt sends an `Idempotency-Key` header, a random id. While an attempt's outcome is unknown, its key is kept for that customer and event (in the tab's `sessionStorage`, so it survives closing the dialog and reloading the page). If the booking went through but the answer was lost, pressing **Confirm booking** again, or closing the dialog and booking the same event again, re-sends the same key. The server then returns that same booking (`200` with `Idempotent-Replayed: true`) instead of booking twice, and the toast says no new booking was made. The key is forgotten once the outcome is known: booked, or definitely refused (4xx). Booking the same event again on purpose afterwards makes a new booking, within the usual 10-ticket limit (a replay never counts twice). If the earlier booking was cancelled in the meantime (say, from My bookings after the answer was lost), the dialog says so, books nothing by itself, and the next **Confirm booking** books anew. If the reopened dialog asks for a different number of tickets, the server refuses with the 409 below, and the next confirm is a new booking. On the server the key is stored with the booking (migration 4, unique per customer), and the check runs in a `BEGIN IMMEDIATE` transaction, so same-key requests racing from separate processes still make one booking. If the unique index ever rejected a second insert, that request is answered as a replay too. Reusing a key for different tickets or another event gets `409` "This booking request was already completed (2 tickets for Rock Night). Check My bookings before booking again." A failed attempt (sold out, say) doesn't use the key up. Requests without the header work as before.
- **Cancelling:** the server cancels a booking only once, so trying again is safe. The list is refreshed, and "already cancelled" just shows the booking as cancelled.
- **Adding seats** isn't safe to repeat blindly, so the dialog warns that it couldn't confirm the result, refreshes the seat count it shows, and leaves the decision to the admin.
- **Creating an event:** the list is refreshed. Saving again can't create a duplicate, because the event code would already be taken. Saving edits again is always safe.
- **Deleting:** trying again is safe; if the event turns out to be gone already, the dialog closes with "… was already deleted."

Login, registration and session handling are unchanged. A `401` still logs out, and the API's login messages, including the rate-limit wait time, are shown as before.

### Logs and request IDs

The server writes **one JSON line per request** to stdout, ready for any log collector:

```json
{"time":"2026-12-12T10:15:02.120Z","level":"info","msg":"request","requestId":"6f1c…","method":"POST","path":"/api/events/3/book","status":201,"durationMs":12.4,"userId":7}
```

- `level` is `info` for 2xx/3xx, `warn` for 4xx and `error` for 5xx. Successful health checks aren't logged, so monitors don't flood the log; failing ones are.
- Every response carries an **`X-Request-Id`** header. A safe incoming `X-Request-Id` from your proxy (letters, digits, `.`, `_`, `-`, up to 128 characters) is reused; otherwise a new UUID is generated. Unexpected errors are logged to stderr with the same id, and the 500 response body includes it as `requestId`, so a user's report can be matched to the log entry.
- Logs never include headers, request bodies or query strings, so passwords, tokens, emails and search text stay out of them. Only the path and the authenticated user's id are recorded.

---

## Times, descriptions, lists and notifications

- **Indian Standard Time**: the API stores and returns UTC. The app always shows IST and labels it ("Sat, 12 Dec 2026, 8:00 pm IST", and "IST" on each date stub), whatever the visitor's time zone. The admin's "Starts at (IST)" field and the date filters are read as IST too (a filter day runs 00:00 to 23:59:59.999 IST). IST has no daylight saving, so conversion is exact. An event edited without touching its time keeps the same stored instant. The seed script sets sample events at IST times even on a UTC server. `TEST_TZ=America/Los_Angeles npm test` runs the frontend tests as if the browser were elsewhere; they pass in UTC, Los Angeles, Kiritimati and IST.
- **Full descriptions**: short descriptions show in full. Long ones show three lines and a "Show full description" button (with `aria-expanded`). Line breaks are kept, and the full text is always in the page for screen readers.
- **Loading and empty states**: while a new search runs, the earlier results stay with "Updating results…". "No events coming up yet." (no filters) is different from "Nothing matches your search." (with a Clear filters button). Failed loads keep what was shown and offer Try again.
- **Filters on phones**: below 640px, dates and prices fold under a "Dates and prices" button that shows how many are set. Their values stay applied while folded, and the panel opens by itself when one has an error. The category chips scroll sideways instead of taking three rows.
- **Admin list**: below 768px each event is a card with Edit, + Seats and Delete always on screen; from 768px it's a table. Both show **Booked**, the confirmed seats and bookings from `GET /api/events/booking-summaries?ids=…` (admin only, at most 100 ids, one query). If the counts can't be loaded, the list still works and shows "—".
- **Booking history**: each ticket shows when it was booked and, if cancelled, when it was cancelled, in IST. The badges are CONFIRMED ✓, EVENT OVER • and CANCELLED ✕, so the status doesn't rely on colour.
- **Notifications**: "Booked 2 tickets for Tughlaq." comes with a working **View in My bookings** link. A notification stays while the pointer is over it or focus is inside it, then resumes from the time it had left. Escape or ✕ dismisses it, and it is announced politely.
- **Login artwork**: the ticket stubs are placed relative to the panel, with the last one pinned to its right edge. They stay inside it at 1024, 1280 and 1440px (checked in a browser).

## Pagination and fonts

- **Pagination**: the events page shows 12 events per page and the admin list 25. Only that page is downloaded (`?page=&pageSize=`, ordered by start time then id, so pages never overlap). The events page keeps the page in the address (`/?category=sports&page=2`), so reloads, shared links and Back/Forward work. New filters go back to page 1 with a single request. A page that no longer exists (events deleted or started) shows the last page instead. Moving to another page puts focus on the results heading ("Upcoming events, page 2 of 3"). Without `page`/`pageSize` the API still returns the full array, so older clients are unaffected; the web app also accepts an array as a single page. My bookings isn't paged: a customer's own list is small and is split into "Coming up" and "Past and cancelled" on the page.
- **Fonts**: the Google Fonts request asks only for the weights in use (Fraunces 500/600, Plex Mono 400/600, Plex Sans 400/500/600; 9 faces down to 7). The font CSS went from 18,288 to 14,675 bytes, measured in a browser. Text shows straight away in local fallbacks (`display=swap`) that are resized to the web fonts. Measured on rendered text, swapping Georgia for Fraunces used to change heading widths by 6–7%; with the resized fallback it's 0–1%. Arial and Courier New already match Plex Sans and Plex Mono. The page is a client-rendered app, so the font CSS downloads alongside the app script. Self-hosting the fonts would remove the third-party request altogether, but that means adding the font files to the repo (see Assumptions).

## Accessibility

The web app aims for WCAG 2.1 AA.

- **Dialogs**: focus moves to the first field when a dialog opens, Tab stays inside it, and focus returns to the button that opened it. The page behind doesn't scroll. Escape, the backdrop and ✕ close it, but not while it is saving. A form with unsaved changes asks "Discard your unsaved changes?" first. Each dialog is named by its title and described by its summary.
- **Forms**: every error is linked to its field (`aria-describedby`) and the field is marked `aria-invalid`. Errors show an icon and read "Error: …", so they don't depend on colour. A failed submit moves focus to the first field with a problem. Required fields are marked with * and `aria-required`.
- **Cancelling a booking**: the buttons name the event ("Cancel booking for Tughlaq"). Focus moves to "Keep it" when the question opens, back to "Cancel booking" when kept (Escape works too), and to the ticket once it is cancelled. Pressing "Yes, cancel" again while it runs sends nothing more.
- **Page structure**: each page sets its tab title ("My bookings · Ticketbooth") and has one h1, including the login page at phone widths. A "Skip to main content" link comes first, and the header, navigation, main area and footer are landmarks.
- **Contrast**: the accent is `#bf400c` (4.6:1 on the paper background, 5.3:1 under white text). Placeholders use the muted grey (5.8:1). Field borders are `#8f8678` (3.6:1). Disabled buttons are solid grey instead of faded, and past or cancelled items are no longer dimmed with opacity. A script that computes the contrast of every visible text element and field border found no failures on the events page, the booking dialog, the filter errors and My bookings.

## Running the tests

```powershell
cd backend
npm test            # 404 tests
npm run coverage    # tests + coverage report (backend/coverage/index.html)
npm run typecheck
npm run build       # type-check + compile to backend/dist
```

```powershell
cd frontend
npm test            # 217 tests
npm run coverage    # frontend/coverage/index.html
npm run build       # type-check + production build
```

**Test report:** [docs/test-report.md](docs/test-report.md) has the full verbose output and coverage tables of both suites, from the latest run on 2026-12-12.

| Suite | Files | Tests | Line coverage | Branch coverage |
|---|---|---|---|---|
| Backend | 23 | 404 passed | 98.14% | 93.76% |
| Frontend | 23 | 217 passed | 97.5% | 93.28% |

Backend tests run the real Express app against a **real SQLite file** in a temp folder (one per test), with an injectable fake clock so tests can move time past an event's start. They cover every acceptance criterion in the spec, including the race scenario (three buyers, 5 seats, 2 each → exactly two succeed), rollback when storing a booking fails, and persistence across closing and reopening the database.

| Backend test file | Covers |
|---|---|
| `health.test.ts` | Health check, including 503 when the database is closed or the schema is missing |
| `requestLogging.test.ts` | Request IDs (generated, reused, unsafe ones replaced), log entry shape and levels, no secrets in logs, 5xx correlation, CORS exposure |
| `migrations.test.ts` | New and pre-migration databases, migration 2 (database blocks deleting events with bookings), migration 3 (revoked tokens table), migration 4 (booking request keys), data preserved, repeat runs, ordered future migrations, rollback of a failing migration, refusing newer databases |
| `backup.test.ts` | Online backup (consistent, self-contained, integrity-checked, no overwrite), restore into new and existing files with a safety copy, upgrading old backups, refusing unusable backups |
| `authExposure.test.ts` | No JWT in any browser-facing response body, `POST /api/auth/token` for API clients (Bearer use, revocation, same errors, shared login limits), login CSRF (form, multipart and text bodies refused), CORS never allows credentials or other origins, CORS off in production, `CLIENT_ORIGIN` validation |
| `sessionSecurity.test.ts` | Session cookie flags (HttpOnly, SameSite, Path, Secure, `__Host-` prefix over HTTPS and unprefixed cookies ignored there), CSRF required for every cookie-authenticated change (missing, wrong, other session's, planted cookie), Bearer clients, `/me`, logout revokes the token (also after restart, only that session, pruning), security headers and the page CSP |
| `ticketLimits.test.ts` | Normal bookings up to 10, over-limit and huge counts refused (400), non-number and bypass payloads, extra fields ignored, per-customer limit across bookings (409 with remaining), parallel requests, cancellations, per event and per customer, existing holdings |
| `rateLimit.test.ts` | Login limits per account and per address (lockout, wait message, Retry-After, reset after success, parallel attempts, no lockout from elsewhere), registration limit, forged X-Forwarded-For ignored (directly and behind a proxy), memory bounds |
| `passwordHasher.test.ts` | bcrypt on worker threads: hash and verify, old hashes still valid, concurrent checks, no event-loop stalls, errors, restart, loads without TypeScript support (Node 20) |
| `auth.test.ts` | Register, login, JWT claims, 401/403 on every protected route, expired, forged and deleted-user tokens, role taken from the database |
| `events.test.ts` | Create, validation, unique codes, upcoming list, get, partial update, delete (allowed without bookings; 409 with counts when confirmed or cancelled bookings exist; 401/403), booking summary, add seats |
| `search.test.ts` | Every filter, AND combination, literal `%`/`_`, include past, range validation |
| `bookingRetry.test.ts` | Idempotency-Key: a retry returns the same booking without taking seats, parallel retries make one booking, replay after the limit or sell-out, new keys book again, no key behaves as before, reuse for different details refused, keys per customer, failed attempts don't use the key, malformed keys, key never exposed, lost response then reopened dialog, extra bookings up to the limit, same key with different details in parallel, cancelling a replayed booking |
| `bookingRetryConcurrency.test.ts` | Same-key bookings from 6 separate processes (own database connections) racing at once make exactly one booking and all get it back; with mixed ticket counts, still one booking and the rest replay or get 409; a second insert rejected by the unique index is answered as a replay; 6 customers racing for the last seat (one gets it, the rest "sold out"), and requests for more than is left never oversell |
| `bookings.test.ts` | Booking rules, frozen price, paise totals, sold out, already started, concurrency, rollback |
| `myBookings.test.ts` | My bookings order and summary, cancellation rules, double cancel, ownership |
| `infrastructure.test.ts` | Persistence, DB constraints, 404 route, CORS, seed idempotency, config (including the production `JWT_SECRET` rules, `TRUST_PROXY` validation and `COOKIE_SECURE`), helpers |
| `staticFrontend.test.ts` | Serving the built frontend: index.html and deep links, asset caching, `/api` 404s untouched, missing `index.html` |

---

## Configuration

Backend variables (`backend/.env`, see [`backend/.env.example`](backend/.env.example)):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `4000` | API port |
| `DB_PATH` | `./data/ticketbooth.db` | SQLite file (created on first start) |
| `NODE_ENV` | `development` with `npm run dev`; `production` for the compiled server (`npm start`) | Reported at startup. With `npm run dev`, `production` turns on the strict `JWT_SECRET` rules. The compiled server always applies them |
| `JWT_SECRET` | dev-only fallback (`npm run dev` only) | Token signing secret. **Always required by the compiled server (`npm start`), at least 32 characters**, and never the dev fallback |
| `JWT_EXPIRES_IN` | `8h` | Token lifetime |
| `CLIENT_ORIGIN` | `http://localhost:5173` in development; none in production | An exact origin (`https://app.example.com`, no trailing slash) allowed to call the API with CORS, **Bearer tokens only**: CORS never allows cookies. The web app doesn't need it (it is same-origin). `false`/`none` turn CORS off. See [CORS and deployments](#cors-and-deployments) |
| `STATIC_DIR` | unset (API only) | Folder with the built frontend to serve from the API, e.g. `../frontend/dist`. Must contain `index.html` |
| `COOKIE_SECURE` | `true` in production, `false` otherwise | Marks the login cookies `Secure` (sent only over HTTPS, and to `localhost`) and turns on HSTS. Set `false` only to test a production build over plain HTTP on another machine |
| `TRUST_PROXY` | unset (off) | Behind a reverse proxy: the proxy's address(es), so the real client address is used for login limits. `loopback`, an IP, a subnet like `10.0.0.0/8`, or `uniquelocal`, comma-separated. `true` and hop counts are refused (spoofable). Leave unset otherwise |
| `ADMIN_EMAIL` | `admin@ticketbooth.test` | First admin, created by `npm run seed` |
| `ADMIN_PASSWORD` | — (required for seeding) | First admin's password |
| `ADMIN_NAME` | `Box Office` | First admin's display name |
| `BACKUP_DIR` | `./backups` | Where `npm run backup` writes when no file name is given |

Frontend (`frontend/.env`, optional): `VITE_API_PROXY`, where the dev server forwards `/api` (default `http://localhost:4000`).

---

## API reference

All bodies are JSON. Protected routes need the session cookie that login sets (the web app) or `Authorization: Bearer <token>` with a token from `/api/auth/token` (API clients). With the cookie, requests that change something also need the `X-CSRF-Token` header ([details](#sessions-csrf-and-security-headers)). Errors look like `{ "error": "message", "details": [{ "field", "message" }] }`.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/api/health` | anyone | `{ "status": "ok", "database": "ok" }`, or 503 `{ "status": "error", "database": "unreachable" }` when the database can't be queried |
| POST | `/api/auth/register` | anyone | `{ name, email, password }` → 201 `{ user, csrfToken }` and the session cookies (always role `user`). The token is only in the HttpOnly cookie. 400 lists every invalid field; 409 with an `email` detail when the email is taken. 429 past the [registration limit](#login-and-registration-limits) |
| POST | `/api/auth/login` | anyone | `{ email, password }` → `{ user, csrfToken }` and the session cookies (browsers). 429 after too many failed attempts |
| POST | `/api/auth/token` | anyone | `{ email, password }` → `{ token, tokenType: "Bearer", expiresAt, user }`, no cookies (API clients). Same 401/429 rules as login, shared limits |
| GET | `/api/auth/me` | logged in | `{ user, csrfToken }` for the current session; 401 when it's expired or logged out |
| POST | `/api/auth/logout` | logged in | Revokes this session's token on the server and clears the cookies → 204 |
| GET | `/api/events` | logged in | Upcoming events, soonest first (then by id). Optional `page` and `pageSize` (1-50, default 12): with either, the answer is `{ items, page, pageSize, total, totalPages }` instead of the array |
| GET | `/api/events/search` | logged in | `q`, `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice`, `includePast`, plus the same optional `page`/`pageSize`. Invalid filters and paging are reported together |
| GET | `/api/events/:id` | logged in | One event |
| POST | `/api/events` | admin | Create → 201. 400 lists every invalid field (including a past date); 409 when only the code is taken |
| PUT | `/api/events/:id` | admin | Partial update of details (not seats) |
| DELETE | `/api/events/:id` | admin | Delete an event with no bookings → 204. Any booking (confirmed or cancelled) → 409 `{ error, bookings: { total, confirmed, cancelled, confirmedTickets } }` |
| GET | `/api/events/booking-summaries?ids=1,2,3` | admin | `{ "1": { total, confirmed, cancelled, confirmedTickets }, … }` for up to 100 events; unknown ids get zeros |
| GET | `/api/events/:id/booking-summary` | admin | Booking counts for an event: `{ total, confirmed, cancelled, confirmedTickets }` |
| POST | `/api/events/:id/book` | logged in | `{ "tickets": 2 }` → 201 booking. Optional `Idempotency-Key` header (8–100 letters, digits, `-`, `_`): repeating a request that succeeded returns the same booking with 200 instead of booking again ([details](#when-something-goes-wrong-messages-retry-and-duplicate-protection)). 1–10 tickets per booking (400 otherwise). 409 when it would take the customer past 10 tickets for the event, or there aren't enough seats |
| POST | `/api/events/:id/add-seats` | admin | `{ "seats": 50 }` → updated event |
| GET | `/api/bookings/me` | logged in | Caller's bookings, newest first, with event summary |
| POST | `/api/bookings/:id/cancel` | owner | Cancel → updated booking |

Main status codes: 400 validation (incl. invalid JSON and non-numeric ids), 401 not logged in or session invalid (expired, logged out), 403 wrong role, not your booking, or missing CSRF token, 404 unknown event/booking/route, 409 duplicate email or code, sold out, too few seats, already started, already cancelled, 500 generic message plus a `requestId` (details only in the server log, under the same id), 503 health check failed. Every response has an `X-Request-Id` header.

Example (get a token with `POST /api/auth/token` first):

```powershell
curl.exe -X POST http://localhost:4000/api/auth/token -H "Content-Type: application/json" -d "{\"email\": \"you@example.com\", \"password\": \"your-password\"}"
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
- **Auth middleware** accepts the session cookie (plus the CSRF header for changes) or a Bearer token, refuses revoked tokens, and re-loads the user from the database on every request, so a deleted account or a role change applies immediately. The database role, not the token's, decides permissions.
- **Frontend:** `api/` (typed fetch client and one function per endpoint), `auth/` (remembered profile, CSRF token from its cookie, start-up session check, server logout, route guard), `components/`, `pages/`, `admin/`, `lib/` (formatting, hooks, booking request keys kept per customer and event until the outcome is known). A 401 on an authenticated request clears the session, which sends the user back to the login screen with a "session ended" message; a 403 re-checks the role; other tabs follow logins and logouts. `api/client.ts` turns every failure into a friendly `ApiError` (network, timeout, unavailable, server, client), and `ErrorPanel` shows it with an optional Try again button.

---

## Project structure

```
backend/
  src/
    app.ts  server.ts  config.ts
    db/            connection, schema, migrations (user_version), backup + restore
    domain/        types, money (paise), clock and ticket limits
    repositories/  all SQL
    services/      auth, events, bookings (business rules), bcrypt worker pool
    routes/        handlers + zod schemas
    http/          auth middleware (cookie + CSRF, Bearer), session cookies, security headers, errors, presenters, validation, rate limits, static frontend serving
    scripts/       CLIs: seed, migrate, backup, restore (+ seedData.ts)
  tests/           one file per feature + helpers.ts (test app, fake clock, sign-up helpers)
  build.mjs        production build (esbuild) → dist/
frontend/
  src/
    api/  auth/  components/  pages/  admin/  lib/  test/
docs/
  test-report.md
  screenshots/     README screenshots
prompts/           AI chat history (see "My AI Usage")
```

---

## Screenshots

Taken from the running app with the sample data from `npm run seed`. The files are in [`docs/screenshots/`](docs/screenshots/).

**Log in**

![Login page with the Ticketbooth artwork and the login form](docs/screenshots/01-login.png)

**Upcoming events, with search and filters.** The sold-out event's button is disabled.

![Events dashboard with search, category chips, date and price filters, and event cards](docs/screenshots/02-events.png)

**Booking dialog.** Choose the number of tickets and see the total before confirming.

![Book tickets dialog set to 2 tickets, showing the total price](docs/screenshots/03-booking-dialog.png)

**My bookings, with a Cancel button on bookings that can still be cancelled**

![My bookings page listing two confirmed upcoming bookings, each with a Cancel booking button](docs/screenshots/04-my-bookings.png)

**Manage events (admin): edit, add seats and delete**

![Admin Manage events table with price, booked seats, seats left and Edit, + Seats and Delete buttons](docs/screenshots/05-admin-events.png)

**Edit an event (admin)**

![Edit event form with code, category, name, venue, description, start time and price](docs/screenshots/06-admin-edit-event.png)

**On a phone.** The date and price filters fold into a panel.

![Events page at phone width with a collapsible Dates and prices filter](docs/screenshots/07-mobile-events.png)

---

## Assumptions, limitations and deviations

- **Development process and TDD.** The brief asks for a visible Red-Green-Refactor pattern in the commit history. This history does not show one, and I want to be upfront about why:
  - The first version of the app was generated with Claude Code in a single session, with its test suite written alongside the code rather than test by test. It went into the repository as one baseline commit.
  - After that, each change was made as one commit per finding (TB-01 to TB-29) that contains both the code and its tests. Every change had to come with tests, and both suites, the type checks and the production builds had to pass before it could be committed. Tests and code were not committed separately, though, so the history doesn't show a failing test before each fix.
  - The result is a well-tested codebase (404 backend and 217 frontend tests, about 98% line coverage on the backend; see [Running the tests](#running-the-tests)), but not a commit-by-commit TDD record. I have not rewritten the history to look test-first: it matches the chat history in `prompts/`. Working test-first, with a separate commit for each red, green and refactor step, is what I would do differently next time.
- **No payments, e-tickets, emails, seat maps, waitlists or password reset**, as the spec's non-goals say. A booking reserves seats only.
- **Ticket limits** are enforced by the API, not just the UI: at most **10 tickets per booking**, and at most **10 confirmed tickets per customer for each event** across all their bookings, so splitting into several bookings doesn't get round it. Cancelled bookings don't count. A bigger booking is a `400` (`tickets: must be at most 10 per booking`). Going past the per-customer limit is a `409` that says how many more are allowed, e.g. "You already have 8 tickets for this event. Each customer can book up to 10, so you can add 2 more.", with `limit: { perCustomerPerEvent, alreadyBooked, remaining }`. The check runs inside the booking transaction, so parallel requests can't slip past it. Bookings made before the limit existed are kept. The numbers live in `backend/src/domain/limits.ts`; the booking dialog shows the same ones.
- **Sold out vs started:** when an event is both, the card shows "Already started".
- **Dates:** stored and sent in UTC and shown in the browser's time zone. In the search API a bare `to` date covers the whole UTC day. The UI sends exact local-day boundaries instead.
- **Edit form:** only changed fields are sent. Changing an event's date re-checks that it is in the future. Editing other fields of a past event is allowed.
- **Seeding** needs `ADMIN_PASSWORD` in `.env`. Nothing secret is hard-coded.
- **Fonts** (Fraunces, IBM Plex Sans/Mono) load from Google Fonts, with system fallbacks when offline.
- **Not built:** the spec's optional N1 (a script that regenerates README screenshots).
- **Test counts** are higher than the spec's estimate (404 backend / 217 frontend versus 97 / 36).
- **Single process:** better-sqlite3 is synchronous, so one API process serializes writes. That is fine for this scale, and the guarded updates keep it correct even with several processes.
- **Node 25+ and tests:** newer Node versions define a global `localStorage` that hides jsdom's. `frontend/src/test/setup.ts` installs an in-memory Storage for tests. Real browsers are unaffected.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| "We couldn't reach Ticketbooth" or "Ticketbooth is temporarily unavailable" in the web app | The API isn't answering. Start it (`cd backend && npm run dev`) and press **Try again**. Check `VITE_API_PROXY` if you changed the port. |
| "Something went wrong on our side… Reference: 6f1c2a9b" | Search the server log for the reference (`requestId` starting with it) to find the error. |
| `npm run seed` says `ADMIN_PASSWORD must be 8-128 characters` | Set it in `backend/.env`. |
| `Configuration error: JWT_SECRET must be set` / `must be at least 32 characters` / `must not be the development fallback` | The compiled server (`npm start`) always needs a random `JWT_SECRET` of at least 32 characters, even with `NODE_ENV=development` (see [Production](#production)). For local development without a secret, use `npm run dev`. |
| `STATIC_DIR must contain index.html` | Run `npm run build` in `frontend/`, and check that `STATIC_DIR` is correct relative to the folder you start the API from. |
| Everyone was logged out after restarting the API | You changed `JWT_SECRET`, so old tokens no longer verify. Log in again. (Also expected once after upgrading to the cookie-based login.) |
| Login seems to work but you're immediately back on the login screen (production build) | The login cookie is `Secure` in production, so the browser drops it over plain HTTP from another machine. Serve over HTTPS, or set `COOKIE_SECURE=false` for a local test. |
| "Security check failed: this request is missing its CSRF token" | The CSRF cookie (`tb_csrf`, or `__Host-tb_csrf` over HTTPS) was deleted or belongs to an older login. Reload the page, or log out and in again. |
| `better-sqlite3` fails to install | It ships prebuilt binaries for current Node versions. On an unusual platform, install build tools (Python + a C++ compiler) and run `npm install` again. |
| Start again with fresh data | Stop the API, run `npm run backup` if you might want the data back, delete `backend/data/`, then run `npm run seed`. |
| `Database schema version N is newer than this version of Ticketbooth supports` | The database was used by a newer release. Deploy that release again, or restore a backup made with this one (`npm run restore`). |
| `Restore failed: Could not replace … is the server still running?` | Stop the API and run the restore again. |
| Port 4000 or 5173 is busy | Change `PORT` (and `VITE_API_PROXY` to match), or run Vite with `npm run dev -- --port 5174` (it forwards `/api`, so `CLIENT_ORIGIN` doesn't need to change). |

---

## My AI Usage

**Tools used**
- **Claude Code**, Anthropic's coding agent, running the Claude Opus 5.5 model in the Claude desktop app. I used it for all of the AI-assisted work in this project, across two sessions.
- Its **built-in browser** (inside the desktop app), which it used to run the production build and check real user journeys at different screen sizes.

No other AI tool wrote code for this repository.

**How I used it**
- **Building the first version (11 Dec).** I gave Claude Code the kata brief (PDF) and my application specification (`specs.md`) and asked it to generate the complete application. It set up both projects and wrote the Express/SQLite backend, the React frontend and both test suites. It then ran the type checks, tests and production build, and clicked through register → book → cancel in a browser.
- **Reviewing before changing anything (12 Dec).** I first asked for a full product review with no code changes: act as a senior engineer, designer, UX specialist and QA analyst, and back every finding with evidence from the code or the running app. That produced the 29 findings (TB-01 to TB-29) that drove the rest of the work.
- **Making the project safe to change.** Before any fixes, I had it set up Git: a baseline commit, a `.gitignore` that keeps `.env`, databases and backups out, a `.gitattributes` for consistent line endings, and a check of the repository's Git identity.
- **Fixing findings one at a time.** For each finding I wrote a focused prompt with its own requirements and constraints. Every change had to come with tests, both suites and the production builds had to pass, and only then could it make a separate commit. This covered:
  - **Production readiness:** production build, refusing insecure configuration, migrations, backup and restore, structured logs and a real health check.
  - **Security:** rate limiting, non-blocking password hashing, HttpOnly session cookies, CSRF tokens, server-side logout, security headers and CSP, backend ticket limits, and keeping booking history when events are deleted.
  - **Reliability:** friendly errors with retry, idempotent bookings, booking conflicts.
- **Finishing the remaining work in one structured prompt.** The last prompt covered:
  - **Accessibility:** dialogs, focus management, accessible form errors, WCAG AA contrast, page structure.
  - **UX:** IST times, full descriptions, loading and empty states, mobile and responsive layouts, notifications, cancellation history.
  - **Performance:** server-side pagination, lighter font loading.
  - Then a full regression, a security review and a final status audit of every finding.
- **Debugging.** Claude Code diagnosed and fixed failures as they came up. Some examples:
  - Tests that moved the fake clock past the token lifetime needed a fresh login.
  - Node's built-in `localStorage` hid jsdom's in the frontend tests.
  - Node on Windows ignores the `TZ` variable, so the time-zone tests needed another way to set the zone.
- **Documentation.** It wrote and updated most of this README (setup, API, production, validation, accessibility, pagination and testing sections) as each change landed.

**What I checked before accepting changes**
- **Evidence before commits.** I required each task to run the backend and frontend suites, the type checks and the production builds before committing. I read the reported results and the commit list before moving on. The final run shows 404 backend and 217 frontend tests passing.
- **Follow-up questions before closing a task.** Several of these found real gaps that were then fixed:
  - Whether the compiled server could still fall back to the development JWT secret if `NODE_ENV` was set wrongly.
  - Whether the bcrypt worker ran on the supported Node.js version, and whether `TRUST_PROXY` could trust spoofed IP headers.
  - Whether returning the JWT in response bodies still exposed it to the browser.
  - Whether a booking whose response was lost could be duplicated by closing and reopening the dialog with a new idempotency key.
- **Ground rules in my prompts:**
  - Test only on scratch databases, never my real data.
  - Never put secrets or tokens in logs, URLs, `localStorage`, commits or reports.
  - No unnecessary dependencies, no unrelated changes.
  - Never claim a test passed unless it actually ran.
  - Never push to a remote.
- **Decisions I kept for myself.** For example, the final security review found a zod advisory whose fix is a major-version upgrade. I chose not to do that upgrade yet and kept it listed as an open item.

**What I learned**
- AI output needs evidence, not trust. Twice the assistant had to correct itself:
  - It first reported that the time-zone tests passed in four zones, then found that Node on Windows had ignored the setting. Once fixed, two real failures showed up.
  - It ran a formatter that isn't a project dependency, which downloaded it and reformatted a file. It reverted that before committing.
  Asking for exact commands and outputs, and for "inspect before changing", made mistakes like these visible.
- Small, focused prompts with explicit constraints worked better than broad ones. A review-only phase before any code changes gave me a clear plan, a shared vocabulary (the TB numbers) and an easy way to track progress.
- The most useful thing I did was ask "what could still go wrong?" before closing each task. The edge cases found that way, such as duplicate bookings after a lost response or a dev secret slipping into production, are exactly what a quick happy-path test misses.
- AI made it practical to cover far more ground than I could have alone: security hardening, accessibility audits, regression tests, documentation. Judging what was good enough, and what to defer, stayed my job.

**Commit history and co-authorship:** every commit in this repository was made with AI assistance. Each ends with a `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` trailer.

**Chat history:** the `prompts/` folder contains both Claude Code sessions as originally saved (`.jsonl`). The only redactions are my email address, my local username in file paths, generated test passwords and secrets, and one session token.
