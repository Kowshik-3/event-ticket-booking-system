# Test report

Generated 2026-12-11 on Node v26.15.0 by running `npm run coverage` in each folder.

## Backend (`backend/`)

```text

 RUN  v3.2.7 C:/Users/sayak/Desktop/Event Booking/backend
      Coverage enabled with v8

 ✓ tests/health.test.ts > GET /api/health > returns 200 { status: "ok" } without a token (AC1) 103ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > creates a customer and returns a token plus the public profile 148ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > ignores "role": "admin" in the body (AC2) 36ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > stores only a bcrypt hash of the password (AC2) 35ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > books tickets at the current price and takes the seats (AC10) 154ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > GET /api/bookings/me > returns only the caller’s bookings, newest first, with an event summary (AC15) 186ms
 ✓ tests/infrastructure.test.ts > infrastructure > persistence > keeps data written through the API after the database is closed and reopened (AC18) 231ms
 ✓ tests/search.test.ts > GET /api/events/search > returns every upcoming event, soonest first, with no filters 188ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > creates an event and returns it with price in rupees 179ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > stores the price as integer paise 48ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > never returns the password hash 35ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects a duplicate email regardless of case with 409 (AC3) 35ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"email":"a@example.com","password":"correct-horse"} with 400 naming the field 29ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > stores the total in paise without floating-point error (L7) 59ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > lets an admin book like any customer 55ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > GET /api/bookings/me > keeps the price paid after the admin changes the event price (AC15) 73ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > GET /api/bookings/me > returns [] for a user with no bookings 45ms
 ✓ tests/infrastructure.test.ts > infrastructure > persistence > enforces non-negative seats at the database level 24ms
 ✓ tests/infrastructure.test.ts > infrastructure > HTTP edge cases > returns 404 with the method and path for an unknown route (E24) 32ms
 ✓ tests/infrastructure.test.ts > infrastructure > HTTP edge cases > allows only the configured CORS origin 28ms
 ✓ tests/infrastructure.test.ts > infrastructure > HTTP edge cases > does not advertise Express 24ms
 ✓ tests/search.test.ts > GET /api/events/search > combines venue and maxPrice with AND (S3) 82ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > trims and upper-cases the code (AC6) 49ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects a duplicate code, ignoring case, with 409 (AC6) 61ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"name":"A","email":"not-an-email","password":"correct-horse"} with 400 naming the field 30ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"name":"A","email":"a@example.com","password":"short"} with 400 naming the field 28ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"name":"A","email":"a@example.com","password":12345678} with 400 naming the field 25ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"name":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx","email":"a@example.com","password":"correct-horse"} with 400 naming the field 27ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=0 with 400 and leaves seats unchanged (AC11) 66ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=-2 with 400 and leaves seats unchanged (AC11) 60ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > cancels, sets cancelledAt and returns the seats (AC16) 70ms
 ✓ tests/infrastructure.test.ts > infrastructure > seed > creates one admin and the seven sample events, and is safe to run twice (F14) 40ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > requires JWT_SECRET in production 24ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > applies documented defaults 21ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > rejects an invalid port 21ms
 ✓ tests/search.test.ts > GET /api/events/search > matches q against name, venue or code, case-insensitively 93ms
 ✓ tests/search.test.ts > GET /api/events/search > filters by name 86ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > defaults description to an empty string 49ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > normalises startsAt with an offset to UTC 48ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > explains a short password in plain words 26ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/login > returns a token whose sub is the user id and role claim matches (AC4) 39ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/login > gives an admin a token with the admin role 31ms
 ✓ tests/infrastructure.test.ts > infrastructure > helpers > converts money without floating-point error 24ms
 ✓ tests/infrastructure.test.ts > infrastructure > helpers > escapes LIKE wildcards 20ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=1.5 with 400 and leaves seats unchanged (AC11) 58ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets="2" with 400 and leaves seats unchanged (AC11) 60ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > refuses a second cancel and returns seats only once (AC16, E19) 78ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > refuses concurrent double cancels beyond the first 71ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects a date in the past with 400 on startsAt (AC7) 50ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid price with 400 naming that field (AC7) 49ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/login > returns the same 401 for a wrong password and an unknown email (AC4) 45ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/login > rejects a missing password with 400 26ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/events returns 401 without a token (AC5) 35ms
 ✓ tests/search.test.ts > GET /api/events/search > filters by category 74ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > forbids another customer from cancelling (AC17, E18) 78ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=null with 400 and leaves seats unchanged (AC11) 62ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=1001 with 400 and leaves seats unchanged (AC11) 61ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/events/search returns 401 without a token (AC5) 24ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/events/1 returns 401 without a token (AC5) 28ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events returns 401 without a token (AC5) 25ms
 ✓ tests/auth.test.ts > auth > protected endpoints > put /api/events/1 returns 401 without a token (AC5) 23ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid price with 400 naming that field (AC7) 51ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid price with 400 naming that field (AC7) 45ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid price with 400 naming that field (AC7) 44ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an unknown category with 400 92ms
 ✓ tests/search.test.ts > GET /api/events/search > filters by an inclusive price range 76ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > forbids an admin from cancelling someone else’s booking (AC17) 57ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > refuses to cancel once the event has started, seats unchanged (AC17, E20) 74ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects a missing tickets field with 400 (AC11) 81ms
 ✓ tests/auth.test.ts > auth > protected endpoints > delete /api/events/1 returns 401 without a token (AC5) 24ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events/1/book returns 401 without a token (AC5) 24ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events/1/add-seats returns 401 without a token (AC5) 25ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/bookings/me returns 401 without a token (AC5) 24ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid seatsAvailable with 400 naming that field (AC7) 46ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid seatsAvailable with 400 naming that field (AC7) 46ms
 ✓ tests/search.test.ts > GET /api/events/search > filters by date range, with a bare "to" date covering the whole day 74ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > returns 404 for an unknown booking (E9) 51ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > returns 400 for a non-numeric id (E3) 44ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects a body that is not JSON with 400 (E2) 61ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > refuses more tickets than seats left with 409 (AC12, E15) 59ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/bookings/1/cancel returns 401 without a token (AC5) 29ms
 ✓ tests/auth.test.ts > auth > protected endpoints > rejects a header that is not a Bearer token 33ms
 ✓ tests/auth.test.ts > auth > protected endpoints > rejects a forged token 35ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid category with 400 naming that field (AC7) 47ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid code with 400 naming that field (AC7) 45ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid code with 400 naming that field (AC7) 43ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > shows the cancelled booking in my bookings (S4) 59ms
 ✓ tests/search.test.ts > GET /api/events/search > accepts full date-times for the range 80ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > uses the singular for one seat 49ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > refuses a sold-out event with 409 (AC12, E16) 53ms
 ✓ tests/auth.test.ts > auth > protected endpoints > rejects an expired token 39ms
 ✓ tests/auth.test.ts > auth > protected endpoints > rejects the token of a user who no longer exists (F3) 34ms
 ✓ tests/auth.test.ts > auth > protected endpoints > uses the role from the database, not the token (L4) 35ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid code with 400 naming that field (AC7) 47ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid name with 400 naming that field (AC7) 44ms
 ✓ tests/search.test.ts > GET /api/events/search > treats % and _ literally (E23, S3) 106ms
 ✓ tests/search.test.ts > GET /api/events/search > returns [] when nothing matches (E22) 74ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > allows booking exactly the seats left, reaching zero 58ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > refuses booking once the event has started, seats unchanged (AC13, E17) 65ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events returns 403 for a customer (AC5) 33ms
 ✓ tests/auth.test.ts > auth > protected endpoints > put /api/events/1 returns 403 for a customer (AC5) 31ms
 ✓ tests/auth.test.ts > auth > protected endpoints > delete /api/events/1 returns 403 for a customer (AC5) 33ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events/1/add-seats returns 403 for a customer (AC5) 35ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid venue with 400 naming that field (AC7) 46ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid description with 400 naming that field (AC7) 44ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid startsAt with 400 naming that field (AC7) 42ms
 ✓ tests/search.test.ts > GET /api/events/search > excludes past events unless includePast=true 104ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > returns 404 for an unknown event 44ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > never oversells when several people book at once (S2, E27) 77ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects missing required fields 43ms
 ✓ tests/events.test.ts > events > GET /api/events (upcoming) > omits events that have started and sorts soonest first (AC8) 63ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rolls back the seat change when storing the booking fails (L16) 50ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects minPrice > maxPrice with 400 (E21) 69ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects from > to with 400 (E21) 62ms
 ✓ tests/events.test.ts > events > GET /api/events (upcoming) > orders events at the same time by id 47ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns one event 43ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an invalid minPrice with 400 58ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an invalid maxPrice with 400 64ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 404 for an unknown event 43ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 400 for id "abc" 35ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 400 for id "0" 36ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an invalid from with 400 56ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an invalid includePast with 400 59ms
 ✓ tests/search.test.ts > GET /api/events/search > ignores empty filter values 51ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 400 for id "-1" 39ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 400 for id "1.5" 33ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > changes only the fields sent (AC9) 33ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects seatsAvailable with 400 (AC9, E12) 42ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects unknown fields with 400 35ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects an empty body with 400 (E13) 41ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects a code used by another event with 409 (E10) 36ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > lets an event keep its own code in any case 36ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects moving the date into the past (E11) 36ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > returns 404 for an unknown event 29ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > deletes the event and its bookings, returning 204 (F9, L22) 42ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > returns 404 for an unknown event 29ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > adds seats (AC14) 35ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats=0 with 400 and leaves seats unchanged (AC14) 37ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats=-5 with 400 and leaves seats unchanged (AC14) 39ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats=2.5 with 400 and leaves seats unchanged (AC14) 31ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats="50" with 400 and leaves seats unchanged (AC14) 34ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats=null with 400 and leaves seats unchanged (AC14) 31ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > reopens a sold-out event for booking (L21) 36ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > returns 404 for an unknown event 29ms

 Test Files  7 passed (7)
      Tests  144 passed (144)
   Start at  23:01:27
   Duration  3.58s (transform 455ms, setup 0ms, collect 5.70s, tests 7.58s, environment 2ms, prepare 1.38s)

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |    97.7 |    91.25 |   96.59 |    97.7 |                   
 src               |     100 |    66.66 |     100 |     100 |                   
  app.ts           |     100 |       40 |     100 |     100 | 33-42             
  config.ts        |     100 |       75 |     100 |     100 | 19,33,35-36       
 src/db            |   72.72 |      100 |      50 |   72.72 |                   
  connection.ts    |   71.42 |      100 |      50 |   71.42 | 26-32             
  schema.ts        |     100 |      100 |     100 |     100 |                   
 src/domain        |     100 |      100 |      75 |     100 |                   
  clock.ts         |     100 |      100 |       0 |     100 |                   
  money.ts         |     100 |      100 |     100 |     100 |                   
  types.ts         |     100 |      100 |     100 |     100 |                   
 src/http          |   97.19 |    95.12 |     100 |   97.19 |                   
  auth.ts          |     100 |       90 |     100 |     100 | 36                
  errors.ts        |   92.68 |    94.73 |     100 |   92.68 | 62-64             
  presenters.ts    |     100 |      100 |     100 |     100 |                   
  validation.ts    |     100 |      100 |     100 |     100 |                   
 src/repositories  |   98.58 |      100 |   96.55 |   98.58 |                   
  ...Repository.ts |   94.64 |      100 |   88.88 |   94.64 | 82-84             
  ...Repository.ts |     100 |      100 |     100 |     100 |                   
  ...Repository.ts |     100 |      100 |     100 |     100 |                   
 src/routes        |     100 |    90.76 |     100 |     100 |                   
  authRoutes.ts    |     100 |       60 |     100 |     100 | 12,18             
  bookingRoutes.ts |     100 |      100 |     100 |     100 |                   
  eventRoutes.ts   |     100 |    69.23 |     100 |     100 | 28,34,45,52       
  schemas.ts       |     100 |      100 |     100 |     100 |                   
 src/scripts       |     100 |      100 |     100 |     100 |                   
  seedData.ts      |     100 |      100 |     100 |     100 |                   
 src/services      |   94.47 |    89.74 |     100 |   94.47 |                   
  authService.ts   |   96.05 |    86.95 |     100 |   96.05 | 65-67             
  ...ingService.ts |   96.42 |    89.65 |     100 |   96.42 | 70-71             
  eventService.ts  |   91.04 |     92.3 |     100 |   91.04 | 42-44,63-65       
-------------------|---------|----------|---------|---------|-------------------

```

## Frontend (`frontend/`)

```text

 RUN  v3.2.7 C:/Users/sayak/Desktop/Event Booking/frontend
      Coverage enabled with v8

 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > splits bookings into "Coming up" and "Past and cancelled" 277ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > lists events with "Sold out" for empty ones 171ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > sends logged-out visitors to the login screen 220ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > redirects a customer away from /admin to the events dashboard (S5) 66ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > greets the user and lists upcoming events from /api/events 266ms
npx.cmd : stderr | src/auth/RequireAuth.test.tsx > route guards > logs out automatically when the session is cleared 
(e.g. after a 401)
At line:1 char:678
+ ... tend"; $f = npx.cmd vitest run --coverage --reporter=verbose 2>&1 | O ...
+                 ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (stderr | src/au...g. after a 401):String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
An update to AuthProvider inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at 
https://react.dev/link/wrap-tests-with-act

 ✓ src/components/BookingDialog.test.tsx > BookingDialog > keeps the stepper between 1 and the seats left (AC19) 343ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > offers Cancel only for confirmed bookings of future events 69ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > includes past events through the search endpoint when ticked 233ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > lets an admin open /admin and shows the ADMIN tag 38ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > logs out automatically when the session is cleared (e.g. after a 401) 70ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > shows a 404 page for unknown routes 22ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > cancels after a second "Yes, cancel" click and moves the ticket (S4) 218ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > adds seats (default 50) and confirms with a toast 248ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > "Keep it" backs out without cancelling 173ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > deletes only after confirmation and warns about bookings 155ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > searches through /api/events/search once typing pauses 537ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > shows a refusal from the server on the ticket 147ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > shows an empty state with a way to find events 20ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > logs in, stores the session and opens the dashboard 880ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > caps a booking at 10 tickets even when more seats are left 621ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > blocks a typed value above the maximum 124ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > shows the price breakdown and books the chosen number 217ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > shows a refusal from the server inside the dialog 96ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > shows "One moment…" while sending 477ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > opens the edit form prefilled and saves changes 629ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > closes with "Not now", Escape or a click on the backdrop 157ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > closes a dialog with Escape 113ms
 ✓ src/admin/EventForm.test.tsx > EventForm > sends a full create body with numbers and a UTC date 1659ms
 ✓ src/admin/EventForm.test.tsx > EventForm > checks required fields before sending 90ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > filters by category chip and clears filters 867ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > shows the server error in an alert for wrong credentials 640ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > ignores responses for out-of-date filters 915ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > checks the password length under the field before registering 618ms
 ✓ src/lib/format.test.ts > formatPrice > shows whole rupees without decimals and Indian grouping 2ms
 ✓ src/lib/format.test.ts > formatPrice > shows paise with two decimals 0ms
 ✓ src/lib/format.test.ts > seatsNote > describes plenty, few, one and none 1ms
 ✓ src/lib/format.test.ts > small helpers > pluralizes 0ms
 ✓ src/lib/format.test.ts > small helpers > pads booking references 0ms
 ✓ src/lib/format.test.ts > small helpers > takes the first name 0ms
 ✓ src/lib/format.test.ts > small helpers > knows when an event has started 0ms
 ✓ src/lib/format.test.ts > date inputs > round-trips a datetime-local value through ISO 0ms
 ✓ src/lib/format.test.ts > date inputs > turns a date into the start or end of that local day 0ms
 ✓ src/components/EventCard.test.tsx > EventCard > shows the event details and an enabled Book button 160ms
 ✓ src/components/EventCard.test.tsx > EventCard > disables the button with "Sold out" when no seats are left (AC19) 10ms
 ✓ src/components/EventCard.test.tsx > EventCard > disables the button with "Already started" for an event that has begun (AC19) 11ms
 ✓ src/components/EventCard.test.tsx > EventCard > warns when 10 or fewer seats remain (N2) 5ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > shows the empty state when nothing matches (E22) 438ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > shows the server message when loading fails (E26) 30ms
 ✓ src/admin/EventForm.test.tsx > EventForm > shows a duplicate code from the server under the code field (E10) 1379ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > books tickets, shows a toast and refreshes the list (S1) 268ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > turns date filters into local-day boundaries 0ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > shows server field errors under their fields 703ms
 ✓ src/admin/EventForm.test.tsx > EventForm > on edit, has no seats field and sends only what changed 393ms
 ✓ src/admin/EventForm.test.tsx > EventForm > says so when nothing has changed 67ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > shows a duplicate-email conflict in the alert box 754ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > links between login and register 54ms

 Test Files  9 passed (9)
      Tests  56 passed (56)
   Start at  23:01:33
   Duration  7.21s (transform 665ms, setup 2.35s, collect 4.73s, tests 15.67s, environment 12.52s, prepare 1.92s)

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |   94.85 |    91.68 |   79.85 |   94.85 |                   
 src               |     100 |      100 |     100 |     100 |                   
  App.tsx          |     100 |      100 |     100 |     100 |                   
 src/admin         |   94.57 |     87.8 |   91.17 |   94.57 |                   
  AdminDialogs.tsx |   90.62 |    64.28 |   83.33 |   90.62 | 25-27,33-35,89-91 
  AdminPage.tsx    |   92.99 |    94.73 |   92.85 |   92.99 | ...7,47-51,98-100 
  EventForm.tsx    |   97.88 |    88.73 |   92.85 |   97.88 | 46-47,121-122     
 src/api           |   46.83 |       75 |   18.75 |   46.83 |                   
  client.ts        |    37.5 |       75 |      75 |    37.5 | 38-74,79-80       
  endpoints.ts     |   68.18 |      100 |       0 |   68.18 | 14,21-26          
  types.ts         |     100 |      100 |     100 |     100 |                   
 src/auth          |   93.24 |     87.5 |    90.9 |   93.24 |                   
  AuthContext.tsx  |    93.1 |    83.33 |      80 |    93.1 | 31-32             
  RequireAuth.tsx  |     100 |      100 |     100 |     100 |                   
  session.ts       |   90.62 |    85.71 |     100 |   90.62 | 27-29             
 src/components    |   99.69 |    96.92 |   86.95 |   99.69 |                   
  ...ingDialog.tsx |     100 |    96.15 |      75 |     100 | 37                
  Dialog.tsx       |     100 |      100 |     100 |     100 |                   
  EventCard.tsx    |     100 |      100 |     100 |     100 |                   
  Toast.tsx        |   97.95 |    85.71 |   66.66 |   97.95 | 21                
  ui.tsx           |     100 |      100 |     100 |     100 |                   
 src/lib           |     100 |    92.85 |     100 |     100 |                   
  categories.ts    |     100 |      100 |     100 |     100 |                   
  format.ts        |     100 |    91.17 |     100 |     100 | 77,92,99          
  hooks.ts         |     100 |      100 |     100 |     100 |                   
 src/pages         |   98.26 |    93.66 |   79.41 |   98.26 |                   
  AppShell.tsx     |   94.11 |      100 |   66.66 |   94.11 | 47-49             
  AuthPage.tsx     |     100 |    91.66 |     100 |     100 | 17-19,21          
  EventsPage.tsx   |     100 |    95.23 |      60 |     100 | 90,122            
  ...kingsPage.tsx |   96.05 |    93.33 |     100 |   96.05 | 27-29,52-54       
  NotFoundPage.tsx |     100 |      100 |     100 |     100 |                   
-------------------|---------|----------|---------|---------|-------------------

```

