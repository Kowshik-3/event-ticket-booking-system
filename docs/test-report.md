# Test report

Generated 2026-12-12 on Node v24.16.0 by running `npx vitest run --coverage --reporter=verbose` in each folder (equivalent to `npm run coverage`, listing every test). The local checkout path is shown as `<repo>`.

## Summary

| Suite | Test files | Tests | Statements | Branches | Functions | Lines |
|---|---|---|---|---|---|---|
| Backend | 23 passed | 404 passed | 98.14% | 93.76% | 98.28% | 98.14% |
| Frontend | 23 passed | 217 passed | 97.5% | 93.28% | 92.79% | 97.5% |

The frontend run prints a few React `act(...)` warnings to stderr; they are warnings only and every test passes.

## Backend (`backend/`)

```text

 RUN  v3.2.7 <repo>/backend
      Coverage enabled with v8

 ✓ tests/bookingRetryConcurrency.test.ts > same-key booking requests running in parallel processes > make exactly one booking; every request gets that booking back 538ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > creates a customer, signs them in with the session cookie and returns the public profile 346ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > books tickets at the current price and takes the seats (AC10) 454ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > a retry of a booking that already succeeded returns the same booking and takes no more seats 422ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > uses 10 per booking and 10 per customer for each event 404ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > books 1 tickets normally and takes the seats 74ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > login stores the token in an HttpOnly, SameSite=Strict, host-only cookie 393ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > the CSRF cookie is readable by the page and matches the token's signed claim 48ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > registration signs the browser in the same way 41ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > ignores "role": "admin" in the body (AC2) 106ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > stores only a bcrypt hash of the password (AC2) 35ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > never returns the password hash 36ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > without page/pageSize: the full array, unchanged 466ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > allows 5 failed attempts, then answers 429 with a clear message and Retry-After 455ms
 ✓ tests/bookingRetryConcurrency.test.ts > same-key booking requests running in parallel processes > with different ticket counts: still one booking; the others get it back or a 409, never a second booking 585ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > stores the total in paise without floating-point error (L7) 65ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > books 4 tickets normally and takes the seats 74ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > every login gets its own token id and CSRF token 65ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > failed logins set no cookies 43ms
 ✓ tests/search.test.ts > GET /api/events/search > returns every upcoming event, soonest first, with no filters 527ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > parallel retries with the same key create exactly one booking 122ms
 ✓ tests/backup.test.ts > database backup and restore > writes a consistent, self-contained, integrity-checked copy while the database is open 535ms
 ✓ tests/backup.test.ts > database backup and restore > does not overwrite an existing backup file 26ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > creates an event and returns it with price in rupees 525ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > stores the price as integer paise 65ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects a duplicate email regardless of case with 409 (AC3) 40ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"email":"a@example.com","password":"correct-horse"} with 400 naming the field 38ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"name":"A","email":"not-an-email","password":"correct-horse"} with 400 naming the field 22ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"name":"A","email":"a@example.com","password":"short"} with 400 naming the field 26ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > blocks the right password too while locked, so guessing gains nothing; it works again after the wait 174ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > lets an admin book like any customer 114ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > the cookie alone authenticates reads, and /me returns the user and CSRF token 85ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > books 10 tickets normally and takes the seats 82ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses 11 tickets in one booking with a clear 400, changing nothing 72ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > replays even when the original booking now makes the limit or seat checks fail 85ms
 ✓ tests/search.test.ts > GET /api/events/search > combines venue and maxPrice with AND (S3) 109ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > pages cover every event exactly once, in start-time order with an id tiebreak 203ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"name":"A","email":"a@example.com","password":12345678} with 400 naming the field 43ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > rejects invalid input {"name":"xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx","email":"a@example.com","password":"correct-horse"} with 400 naming the field 28ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/register > explains a short password in plain words 36ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > trims and upper-cases the code (AC6) 130ms
 ✓ tests/search.test.ts > GET /api/events/search > matches q against name, venue or code, case-insensitively 127ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=0 with 400 and leaves seats unchanged (AC11) 178ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > /me without a session is 401 79ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > over HTTPS (secureCookies, production) > uses __Host- prefixed, Secure cookies (a subdomain can't plant or overwrite them) and HSTS 72ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses 50 tickets in one booking with a clear 400, changing nothing 76ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > different keys are different bookings (booking again on purpose still works) 82ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > requests without a key behave exactly as before 90ms
 ✓ tests/backup.test.ts > database backup and restore > restores a backup into a new database file that the app can use 144ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > a page past the end is empty, not an error; no matches give totalPages 0 113ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > filters and paging work together: total counts the matches, not all events 84ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects a duplicate code, ignoring case, with 409 (AC6) 105ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/login > returns a token whose sub is the user id and role claim matches (AC4) 55ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/login > gives an admin a token with the admin role 52ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > says "in a minute" when less than a minute is left 206ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=-2 with 400 and leaves seats unchanged (AC11) 75ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > over HTTPS (secureCookies, production) > authenticates only with the __Host- cookie: an unprefixed one (which a subdomain could set) is ignored 75ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses 1000 tickets in one booking with a clear 400, changing nothing 102ms
 ✓ tests/search.test.ts > GET /api/events/search > filters by name 107ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > refuses to reuse a key for a different booking, and explains what already happened 127ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > a deleted event shifts later pages without duplicates 112ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/login > returns the same 401 for a wrong password and an unknown email (AC4) 126ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > defaults description to an empty string 79ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > normalises startsAt with an offset to UTC 55ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > lets a person who mistypes a few times log in, and a successful login clears their failures 176ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=1.5 with 400 and leaves seats unchanged (AC11) 89ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses 1000000 tickets in one booking with a clear 400, changing nothing 105ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > session cookie > over HTTPS (secureCookies, production) > logout clears the __Host- cookies 72ms
 ✓ tests/search.test.ts > GET /api/events/search > filters by category 118ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > lost response, dialog closed and reopened, same key sent again: the first booking comes back and My bookings shows one 107ms
 ✓ tests/backup.test.ts > database backup and restore > replaces an existing database, keeping a pre-restore safety copy of it 281ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > rejects page=0 with a 400 on page 74ms
 ✓ tests/auth.test.ts > auth > POST /api/auth/login > rejects a missing password with 400 57ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/events returns 401 without a token (AC5) 38ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/events/search returns 401 without a token (AC5) 31ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects a date in the past with 400 on startsAt (AC7) 92ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid price with 400 naming that field (AC7) 48ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets="2" with 400 and leaves seats unchanged (AC11) 107ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=null with 400 and leaves seats unchanged (AC11) 55ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses 9007199254740991 tickets in one booking with a clear 400, changing nothing 79ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses a numeric string (frontend checks bypassed), changing nothing 62ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > CSRF protection for cookie-authenticated changes > refuses a booking without the CSRF header, and books nothing 124ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > treats the email case-insensitively, so changing case does not bypass the limit 94ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an unknown category with 400 80ms
 ✓ tests/search.test.ts > GET /api/events/search > filters by an inclusive price range 79ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > legitimate extra bookings with new keys still work up to the 10-ticket limit; replays never count twice 89ms
 ✓ tests/backup.test.ts > database backup and restore > upgrades a backup made before migrations existed 134ms
 ✓ tests/backup.test.ts > database backup and restore > refuses unusable backups and leaves the database untouched > a missing file 37ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > rejects page=-1 with a 400 on page 101ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/events/1 returns 401 without a token (AC5) 29ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events returns 401 without a token (AC5) 25ms
 ✓ tests/auth.test.ts > auth > protected endpoints > put /api/events/1 returns 401 without a token (AC5) 39ms
 ✓ tests/bookingRetryConcurrency.test.ts > the last seats, wanted by several customers at once (TB-06) > 6 customers in separate processes racing for the last seat: one gets it, the others are told it sold out 657ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid price with 400 naming that field (AC7) 53ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid price with 400 naming that field (AC7) 55ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects tickets=1001 with 400 and leaves seats unchanged (AC11) 89ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > does not lock other accounts on the same network 83ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > CSRF protection for cookie-authenticated changes > refuses a wrong CSRF token, and another session's token 88ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > CSRF protection for cookie-authenticated changes > refuses a planted CSRF cookie with a matching header (the token must match the signed claim) 80ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses an over-limit decimal (frontend checks bypassed), changing nothing 72ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > parallel requests with one key but different details: one booking, the rest replay or are refused 95ms
 ✓ tests/search.test.ts > GET /api/events/search > filters by date range, with a bare "to" date covering the whole day 87ms
 ✓ tests/auth.test.ts > auth > protected endpoints > delete /api/events/1 returns 401 without a token (AC5) 47ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/events/1/booking-summary returns 401 without a token (AC5) 25ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events/1/book returns 401 without a token (AC5) 27ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > rejects page=abc with a 400 on page 105ms
 ✓ tests/backup.test.ts > database backup and restore > refuses unusable backups and leaves the database untouched > a file that is not a database 95ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid price with 400 naming that field (AC7) 47ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid seatsAvailable with 400 naming that field (AC7) 39ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects a missing tickets field with 400 (AC11) 71ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rejects a body that is not JSON with 400 (E2) 64ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > does not let an attacker elsewhere lock the real user out 126ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > CSRF protection for cookie-authenticated changes > accepts the request with the session's CSRF token 96ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses an array (frontend checks bypassed), changing nothing 122ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses an object (frontend checks bypassed), changing nothing 64ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events/1/add-seats returns 401 without a token (AC5) 40ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/bookings/me returns 401 without a token (AC5) 23ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/bookings/1/cancel returns 401 without a token (AC5) 49ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > cancellation is unchanged for a replayed booking: cancels once, seats come back once, a later replay doesn't rebook 93ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > keys belong to one customer: another customer's identical key books normally 79ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > rejects pageSize=51 with a 400 on pageSize 123ms
 ✓ tests/backup.test.ts > database backup and restore > refuses unusable backups and leaves the database untouched > a SQLite database that is not Ticketbooth 75ms
 ✓ tests/search.test.ts > GET /api/events/search > accepts full date-times for the range 125ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid seatsAvailable with 400 naming that field (AC7) 65ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid category with 400 naming that field (AC7) 49ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > refuses more tickets than seats left with 409 (AC12, E15) 69ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > uses the singular for one seat 49ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > counts unknown emails the same way, without revealing whether they exist 84ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > CSRF protection for cookie-authenticated changes > protects cancelling a booking 96ms
 ✓ tests/auth.test.ts > auth > protected endpoints > rejects a header that is not a Bearer token 42ms
 ✓ tests/auth.test.ts > auth > protected endpoints > rejects a forged token 29ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses a boolean (frontend checks bypassed), changing nothing 100ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > rejects pageSize=0 with a 400 on pageSize 108ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > a failed attempt doesn't use up the key: retrying after the problem is fixed books normally 100ms
 ✓ tests/backup.test.ts > database backup and restore > refuses unusable backups and leaves the database untouched > a backup from a newer version 126ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid code with 400 naming that field (AC7) 59ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid code with 400 naming that field (AC7) 54ms
 ✓ tests/search.test.ts > GET /api/events/search > treats % and _ literally (E23, S3) 126ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > does not count malformed requests, which never reach the password check 114ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > refuses a sold-out event with 409 (AC12, E16) 52ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > allows booking exactly the seats left, reaching zero 76ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > CSRF protection for cookie-authenticated changes > protects admin changes: creating, editing and deleting events 90ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > CSRF protection for cookie-authenticated changes > Bearer requests (API clients) need no CSRF token: browsers never add that header 43ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses zero (frontend checks bypassed), changing nothing 64ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses a negative number (frontend checks bypassed), changing nothing 77ms
 ✓ tests/auth.test.ts > auth > protected endpoints > rejects an expired token 59ms
 ✓ tests/auth.test.ts > auth > protected endpoints > rejects the token of a user who no longer exists (F3) 56ms
 ✓ tests/auth.test.ts > auth > protected endpoints > uses the role from the database, not the token (L4) 36ms
 ✓ tests/backup.test.ts > database backup and restore > refuses to restore while the database is open elsewhere (the server is running), changing nothing 97ms
 ✓ tests/backup.test.ts > database backup and restore > refuses to restore a file onto itself 39ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid code with 400 naming that field (AC7) 53ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid name with 400 naming that field (AC7) 56ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > a cancelled booking is still the answer to its key (no surprise re-booking) 75ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > rejects a malformed key "short" with 400 54ms
 ✓ tests/bookingRetryConcurrency.test.ts > the last seats, wanted by several customers at once (TB-06) > asking for more than is left while others race: never oversold, refusals give the seats really left 527ms
 ✓ tests/bookingRetryConcurrency.test.ts > the unique (user, request key) index as last line of defence > a second insert it rejects is answered as a replay, not an error, and writes nothing 25ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > rejects page=1&page=2 with a 400 on page 94ms
 ✓ tests/pagination.test.ts > event list pagination (TB-27) > bad filters and bad paging are reported together 86ms
 ✓ tests/search.test.ts > GET /api/events/search > returns [] when nothing matches (E22) 96ms
 ✓ tests/search.test.ts > GET /api/events/search > excludes past events unless includePast=true 80ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per account > holds under parallel attempts: at most 5 password checks, the rest get 429 107ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > refuses booking once the event has started, seats unchanged (AC13, E17) 69ms
 ✓ tests/backup.test.ts > database backup and restore > reports backup details with inspectBackup 64ms
 ✓ tests/backup.test.ts > database backup and restore > makes file-name-safe timestamps 32ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > CSRF protection for cookie-authenticated changes > refuses tokens issued without a token id or CSRF claim (not revocable) 72ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > logout > revokes the token on the server and clears both cookies 55ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > refuses a huge exponent number sent as raw JSON 55ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events returns 403 for a customer (AC5) 42ms
 ✓ tests/auth.test.ts > auth > protected endpoints > put /api/events/1 returns 403 for a customer (AC5) 45ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid venue with 400 naming that field (AC7) 53ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid description with 400 naming that field (AC7) 45ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > rejects a malformed key "has spaces in it" with 400 66ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > rejects a malformed key "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" with 400 67ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects minPrice > maxPrice with 400 (E21) 83ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > returns 404 for an unknown event 68ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > never oversells when several people book at once (S2, E27) 80ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > logout > a revoked token stays revoked after the server restarts 70ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > logout > ends only that session: the same user's other logins keep working 42ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per booking > ignores extra fields that try to change the limit, price, owner or ticket count 89ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per customer and event, across several bookings > allows reaching exactly 10 across bookings, then refuses more with a 409 explaining the limit 72ms
 ✓ tests/auth.test.ts > auth > protected endpoints > delete /api/events/1 returns 403 for a customer (AC5) 49ms
 ✓ tests/auth.test.ts > auth > protected endpoints > post /api/events/1/add-seats returns 403 for a customer (AC5) 36ms
 ✓ tests/auth.test.ts > auth > protected endpoints > get /api/events/1/booking-summary returns 403 for a customer (AC5) 38ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects an invalid startsAt with 400 naming that field (AC7) 44ms
 ✓ tests/events.test.ts > events > POST /api/events (create) > rejects missing required fields 36ms
 ✓ tests/bookings.test.ts > booking tickets — POST /api/events/:id/book > rolls back the seat change when storing the booking fails (L16) 56ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > rejects a malformed key "bad/char/key!" with 400 53ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > rejects a malformed key "" with 400 63ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects from > to with 400 (E21) 74ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an invalid minPrice with 400 77ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > logout > works for Bearer clients too 38ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > logout > needs the CSRF token, so another site can't log the user out 41ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > logout > without a session is 401 26ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per customer and event, across several bookings > says how many more can be booked, and accepts exactly that many 76ms
 ✓ tests/bookingRetry.test.ts > booking retries with Idempotency-Key (TB-05) > never exposes the key in the booking 53ms
 ✓ tests/events.test.ts > events > GET /api/events (upcoming) > omits events that have started and sorts soonest first (AC8) 70ms
 ✓ tests/events.test.ts > events > GET /api/events (upcoming) > orders events at the same time by id 56ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per network address > stops one address trying many accounts after 30 failures 293ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an invalid maxPrice with 400 90ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > logout > forgets revoked tokens once they would have expired anyway 63ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > logout > a logged-out customer can log in again 49ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > security headers > API responses get a lock-down CSP, no caching and the standard headers 20ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per customer and event, across several bookings > stops ten 1-ticket requests plus one more (splitting does not get round it) 111ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns one event 57ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 404 for an unknown event 42ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 400 for id "abc" 39ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an invalid from with 400 74ms
 ✓ tests/search.test.ts > GET /api/events/search > rejects an invalid includePast with 400 74ms
 ✓ tests/sessionSecurity.test.ts > browser sessions, CSRF, logout and security headers (TB-17) > security headers > errors and authenticated data get them too 39ms
 ✓ tests/sessionSecurity.test.ts > security headers on the served web app > pages get a CSP that only runs the app's own scripts 50ms
 ✓ tests/sessionSecurity.test.ts > security headers on the served web app > the page CSP forbids inline scripts, eval, plugins, <base> tricks and framing 24ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per customer and event, across several bookings > holds under parallel requests: never more than 10 confirmed 81ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per customer and event, across several bookings > does not count cancelled bookings: cancelling frees up the allowance 76ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 400 for id "0" 41ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 400 for id "-1" 48ms
 ✓ tests/sessionSecurity.test.ts > security headers on the served web app > scripts keep their long-lived caching (the API no-store rule doesn't apply) 43ms
 ✓ tests/search.test.ts > GET /api/events/search > ignores empty filter values 83ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per customer and event, across several bookings > is separate for each event and each customer 90ms
 ✓ tests/events.test.ts > events > GET /api/events/:id > returns 400 for id "1.5" 54ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > changes only the fields sent (AC9) 55ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per customer and event, across several bookings > applies to admins booking for themselves too 59ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > per customer and event, across several bookings > keeps bookings made before the limit, but allows no more on top 61ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects seatsAvailable with 400 (AC9, E12) 60ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects unknown fields with 400 65ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > login, per network address > never counts successful logins, so a busy shared network is not blocked 474ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > alongside the existing rules > still reports too few seats when within the limit 63ms
 ✓ tests/ticketLimits.test.ts > ticket limits are enforced by the API (TB-13) > alongside the existing rules > still refuses a started event first 66ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects an empty body with 400 (E13) 59ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects a code used by another event with 409 (E10) 63ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > lets an event keep its own code in any case 53ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > rejects moving the date into the past (E11) 49ms
 ✓ tests/passwordHasher.test.ts > PasswordHasher (bcrypt off the main thread, TB-04) > hashes and verifies passwords 199ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > registration > allows 20 sign-ups an hour from one address, then 429 with a clear message 281ms
 ✓ tests/events.test.ts > events > PUT /api/events/:id (update) > returns 404 for an unknown event 42ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > deletes an event without bookings, returning 204 (F9) 56ms
 ✓ tests/passwordHasher.test.ts > PasswordHasher (bcrypt off the main thread, TB-04) > verifies hashes made before this change (existing users keep working) 236ms
 ✓ tests/passwordHasher.test.ts > PasswordHasher (bcrypt off the main thread, TB-04) > runs many checks at once 21ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > registration > counts duplicate-email attempts (email probing) but not invalid forms 188ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > refuses to delete an event with a confirmed booking, keeping event, booking and seats (TB-03) 67ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > refuses to delete an event whose only bookings are cancelled: they are customer records too 66ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > counts confirmed and cancelled bookings from every customer 80ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > keeps refusing after the event has started 50ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > does not let customers delete events, with or without bookings (403) 91ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > browser login never exposes the JWT to page scripts > login responds with the user and CSRF token only; the JWT is only in the HttpOnly cookie 289ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > browser login never exposes the JWT to page scripts > registration does the same 31ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > browser login never exposes the JWT to page scripts > no other browser-facing auth response contains it either (/me, logout) 49ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > registration > keeps limits separate per client address behind a trusted proxy 217ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > gives every response a fresh X-Request-Id and logs one structured entry 147ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > uses a new id for every request 59ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > reuses a safe incoming X-Request-Id (e.g. from a proxy) 28ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > requires a login to delete (401), leaving the event in place 90ms
 ✓ tests/passwordHasher.test.ts > PasswordHasher (bcrypt off the main thread, TB-04) > does not block the event loop, unlike bcrypt on the main thread 424ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > POST /api/auth/token (API clients) > returns a Bearer token in the body and sets no cookies 63ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > replaces an unsafe incoming id with spaces and quotes 20ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > replaces an unsafe incoming id with JSON-breaking characters 52ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > replaces an unsafe incoming id with an over-long value 86ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > GET /api/bookings/me > returns only the caller’s bookings, newest first, with an event summary (AC15) 601ms
 ✓ tests/passwordHasher.test.ts > PasswordHasher (bcrypt off the main thread, TB-04) > reports bad input as an error instead of crashing 248ms
 ✓ tests/events.test.ts > events > DELETE /api/events/:id > returns 404 for an unknown event 284ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > proxy headers (spoofing) > ignores X-Forwarded-For by default, so a client connecting directly cannot change its address 401ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > POST /api/auth/token (API clients) > the token works with the Authorization header, with no CSRF token needed 313ms
 ✓ tests/infrastructure.test.ts > infrastructure > persistence > keeps data written through the API after the database is closed and reopened (AC18) 630ms
 ✓ tests/infrastructure.test.ts > infrastructure > persistence > enforces non-negative seats at the database level 36ms
 ✓ tests/infrastructure.test.ts > infrastructure > HTTP edge cases > returns 404 with the method and path for an unknown route (E24) 28ms
 ✓ tests/infrastructure.test.ts > infrastructure > HTTP edge cases > allows only the configured CORS origin 22ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > GET /api/bookings/me > keeps the price paid after the admin changes the event price (AC15) 109ms
 ✓ tests/events.test.ts > events > GET /api/events/:id/booking-summary > returns zero counts for an event without bookings 79ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > POST /api/auth/token (API clients) > can be revoked with logout 92ms
 ✓ tests/infrastructure.test.ts > infrastructure > HTTP edge cases > does not advertise Express 26ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > GET /api/bookings/me > returns [] for a user with no bookings 153ms
 ✓ tests/bookingSummaries.test.ts > GET /api/events/booking-summaries (TB-15) > counts confirmed seats and bookings per event; events without bookings get zeros 677ms
 ✓ tests/infrastructure.test.ts > infrastructure > seed > creates one admin and the seven sample events, and is safe to run twice (F14) 139ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > requires JWT_SECRET in production 55ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > logs the user id for authenticated requests, and info for success 288ms
 ✓ tests/passwordHasher.test.ts > PasswordHasher (bcrypt off the main thread, TB-04) > starts fresh workers after close 285ms
 ✓ tests/events.test.ts > events > GET /api/events/:id/booking-summary > counts confirmed and cancelled bookings for the admin 157ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > cancels, sets cancelledAt and returns the seats (AC16) 98ms
 ✓ tests/bookingSummaries.test.ts > GET /api/events/booking-summaries (TB-15) > is for admins only 149ms
 ✓ tests/bookingSummaries.test.ts > GET /api/events/booking-summaries (TB-15) > rejects bad ids  with a 400 naming the field 51ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > never logs passwords, tokens, emails, request bodies or query strings 180ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > logs 5xx responses at error level and includes the request id in the error log and body 42ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > rejects a short JWT_SECRET in production 40ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > rejects the development fallback secret in production 45ms
 ✓ tests/events.test.ts > events > GET /api/events/:id/booking-summary > is for admins only, 404s for unknown events and 400s for bad ids 140ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > adds seats (AC14) 72ms
 ✓ tests/sessionConsistency.test.ts > session consistency for browser sessions (TB-14) > a demoted admin: /me reports the new role at once, and admin actions are refused (403) 514ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > POST /api/auth/token (API clients) > gives the same 401 as login for a wrong password or unknown email, and 400 for a bad body 248ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > proxy headers (spoofing) > ignores X-Forwarded-For from a connection that is not a trusted proxy (directly exposed API) 387ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > proxy headers (spoofing) > behind a trusted proxy, uses the address the proxy appended, not forged entries before it 83ms
 ✓ tests/multipleValidationErrors.test.ts > multiple validation errors (TB-25) > creating an event with many invalid fields lists all of them in one 400 488ms
 ✓ tests/bookingSummaries.test.ts > GET /api/events/booking-summaries (TB-15) > rejects bad ids ?ids= with a 400 naming the field 62ms
 ✓ tests/bookingSummaries.test.ts > GET /api/events/booking-summaries (TB-15) > rejects bad ids ?ids=a,b with a 400 naming the field 37ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > refuses a second cancel and returns seats only once (AC16, E19) 80ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > refuses concurrent double cancels beyond the first 88ms
 ✓ tests/staticFrontend.test.ts > serving the built frontend (STATIC_DIR) > serves index.html at / without caching it 180ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > skips successful health checks but logs failing ones 29ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > exposes X-Request-Id to the browser through CORS 43ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > accepts a strong JWT_SECRET in production and never flags the dev secret 44ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > defaults NODE_ENV to production 26ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > requires JWT_SECRET even when NODE_ENV="development" 31ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > requires JWT_SECRET even when NODE_ENV="test" 24ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats=0 with 400 and leaves seats unchanged (AC14) 72ms
 ✓ tests/sessionConsistency.test.ts > session consistency for browser sessions (TB-14) > a promoted customer gets admin rights without logging in again 153ms
 ✓ tests/passwordHasher.test.ts > PasswordHasher (bcrypt off the main thread, TB-04) > loads on Node versions that cannot run TypeScript (Node 20, early 22) 230ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > POST /api/auth/token (API clients) > shares the login limits, so using both endpoints doesn't double the guesses 119ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > login CSRF: other sites can't sign a visitor in to an account they chose > refuses text/plain bodies with 400 and sets no cookie 53ms
 ✓ tests/requestLogging.test.ts > request ids and request logs > writes no request logs when no sink is configured 37ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > leaves other endpoints alone 108ms
 ✓ tests/multipleValidationErrors.test.ts > multiple validation errors (TB-25) > a past date and a taken code together: one 400 with both fields 129ms
 ✓ tests/multipleValidationErrors.test.ts > multiple validation errors (TB-25) > one problem alone keeps its usual answer: 409 for a taken code, 400 for a past date 65ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > forbids another customer from cancelling (AC17, E18) 65ms
 ✓ tests/staticFrontend.test.ts > serving the built frontend (STATIC_DIR) > serves index.html for client-side routes so reloads work 65ms
 ✓ tests/staticFrontend.test.ts > serving the built frontend (STATIC_DIR) > serves hashed assets with a long immutable cache 42ms
 ✓ tests/staticFrontend.test.ts > serving the built frontend (STATIC_DIR) > serves other static files without a long cache 44ms
 ✓ tests/bookingSummaries.test.ts > GET /api/events/booking-summaries (TB-15) > rejects bad ids ?ids=1,,2 with a 400 naming the field 42ms
 ✓ tests/bookingSummaries.test.ts > GET /api/events/booking-summaries (TB-15) > rejects bad ids ?ids=0 with a 400 naming the field 46ms
 ✓ tests/bookingSummaries.test.ts > GET /api/events/booking-summaries (TB-15) > rejects bad ids ?ids=1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44,45,46,47,48,49,50,51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80,81,82,83,84,85,86,87,88,89,90,91,92,93,94,95,96,97,98,99,100,101 with a 400 naming the field 48ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > requires JWT_SECRET even when NODE_ENV="staging" 26ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > requires JWT_SECRET even when NODE_ENV="production" 29ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > requires JWT_SECRET even when NODE_ENV="" 23ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > rejects a short secret even when NODE_ENV=development 26ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats=-5 with 400 and leaves seats unchanged (AC14) 61ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats=2.5 with 400 and leaves seats unchanged (AC14) 52ms
 ✓ tests/sessionConsistency.test.ts > session consistency for browser sessions (TB-14) > a deleted account: the session stops working (401) 54ms
 ✓ tests/sessionConsistency.test.ts > session consistency for browser sessions (TB-14) > logging out in one tab ends the session for every tab sharing the cookie (revoked, 401) 55ms
 ✓ tests/sessionConsistency.test.ts > session consistency for browser sessions (TB-14) > an expired session answers 401 on /me 42ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > login CSRF: other sites can't sign a visitor in to an account they chose > refuses application/x-www-form-urlencoded bodies with 400 and sets no cookie 50ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > login CSRF: other sites can't sign a visitor in to an account they chose > refuses multipart/form-data; boundary=x bodies with 400 and sets no cookie 46ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CORS never lets another origin use the session cookies > an unlisted origin gets no permission (the allowed origin never echoes it) 26ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > can be turned off (authRateLimits: false) 114ms
 ✓ tests/multipleValidationErrors.test.ts > multiple validation errors (TB-25) > editing an event reports a taken code and a past date together 64ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > forbids an admin from cancelling someone else’s booking (AC17) 67ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > refuses to cancel once the event has started, seats unchanged (AC17, E20) 83ms
 ✓ tests/staticFrontend.test.ts > serving the built frontend (STATIC_DIR) > keeps the API working and unknown API routes as JSON 404s 63ms
 ✓ tests/staticFrontend.test.ts > serving the built frontend (STATIC_DIR) > does not answer non-GET requests with the page 37ms
 ✓ tests/rateLimit.test.ts > auth rate limits (TB-04) > uses the documented defaults 37ms
 ✓ tests/rateLimit.test.ts > RateLimiter > counts per key in fixed windows 0ms
 ✓ tests/rateLimit.test.ts > RateLimiter > undo takes back a hit and reset clears a key 0ms
 ✓ tests/rateLimit.test.ts > RateLimiter > keeps memory bounded: prunes expired windows, then drops the oldest 0ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > rejects the development fallback even when NODE_ENV=development 21ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > compiled production build (productionBuild: true) > never uses the development fallback, whatever NODE_ENV says 22ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > lets only the source (dev) startup use the fallback when NODE_ENV=development 39ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > uses the development fallback secret only outside production 19ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats="50" with 400 and leaves seats unchanged (AC14) 49ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > rejects seats=null with 400 and leaves seats unchanged (AC14) 67ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CORS never lets another origin use the session cookies > even the configured origin is never allowed credentials, so cookies only work same-origin 33ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CORS never lets another origin use the session cookies > a cross-site request that carries the cookie anyway (simple POST) is refused without the CSRF token 90ms
 ✓ tests/multipleValidationErrors.test.ts > multiple validation errors (TB-25) > registration lists every invalid field, and a taken email is a field error too (409, same message) 75ms
 ✓ tests/multipleValidationErrors.test.ts > multiple validation errors (TB-25) > search filters: every invalid parameter at once 49ms
 ✓ tests/staticFrontend.test.ts > serving the built frontend (STATIC_DIR) > refuses to start when STATIC_DIR has no index.html 33ms
 ✓ tests/staticFrontend.test.ts > serving the built frontend (STATIC_DIR) > serves nothing extra when STATIC_DIR is not set 44ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > returns 404 for an unknown booking (E9) 52ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > returns 400 for a non-numeric id (E3) 61ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > reopens a sold-out event for booking (L21) 50ms
 ✓ tests/events.test.ts > events > POST /api/events/:id/add-seats > returns 404 for an unknown event 43ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > reads STATIC_DIR, and leaves it unset by default 24ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > applies documented defaults 27ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > rejects an invalid port 28ms
 ✓ tests/infrastructure.test.ts > infrastructure > config > COOKIE_SECURE: Secure session cookies in production, plain HTTP allowed in development (TB-17) 34ms
 ✓ tests/multipleValidationErrors.test.ts > multiple validation errors (TB-25) > validation errors are kept apart from unexpected server errors (no details, no internals) 65ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CORS never lets another origin use the session cookies > clientOrigin: false turns CORS off entirely (the production default) 46ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CLIENT_ORIGIN configuration > defaults to the Vite dev origin in development and to none in production 20ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CLIENT_ORIGIN configuration > accepts an exact origin, or false/none 26ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CLIENT_ORIGIN configuration > warns at startup when production still allows the dev origin (a leftover from an old .env) 24ms
 ✓ tests/myBookings.test.ts > my bookings and cancellation > POST /api/bookings/:id/cancel > shows the cancelled booking in my bookings (S4) 71ms
 ✓ tests/infrastructure.test.ts > infrastructure > helpers > converts money without floating-point error 20ms
 ✓ tests/infrastructure.test.ts > infrastructure > helpers > escapes LIKE wildcards 21ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > accepts proxy addresses: undefined → false 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > accepts proxy addresses: "" → false 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > accepts proxy addresses: "false" → false 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > accepts proxy addresses: "loopback" → "loopback" 2ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > accepts proxy addresses: " 10.0.0.0/8 " → "10.0.0.0/8" 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > accepts proxy addresses: "loopback,10.0.0.5" → "loopback, 10.0.0.5" 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > accepts proxy addresses: "uniquelocal" → "uniquelocal" 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > accepts proxy addresses: "::1" → "::1" 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > refuses "true", which would believe forged X-Forwarded-For headers 1ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > refuses "TRUE", which would believe forged X-Forwarded-For headers 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > refuses "1", which would believe forged X-Forwarded-For headers 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > refuses "2", which would believe forged X-Forwarded-For headers 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > refuses "loopback, 1", which would believe forged X-Forwarded-For headers 0ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > refuses values Express cannot parse, with a clear message instead of a crash later 1ms
 ✓ tests/infrastructure.test.ts > TRUST_PROXY (TB-04) > is off unless configured 1ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CLIENT_ORIGIN configuration > refuses https://app.example.com/ (it would never match, or would let any site in) 21ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CLIENT_ORIGIN configuration > refuses https://app.example.com/app (it would never match, or would let any site in) 15ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CLIENT_ORIGIN configuration > refuses * (it would never match, or would let any site in) 17ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CLIENT_ORIGIN configuration > refuses app.example.com (it would never match, or would let any site in) 15ms
 ✓ tests/authExposure.test.ts > TB-17 review: token exposure, API-client tokens, CORS and login CSRF > CLIENT_ORIGIN configuration > refuses ftp://app.example.com (it would never match, or would let any site in) 16ms
 ✓ tests/istTimes.test.ts > IST times (TB-23) > seeds events at the IST wall-clock time, whatever the server zone 3ms
 ✓ tests/istTimes.test.ts > IST times (TB-23) > uses the IST date for "today" near midnight 0ms
 ✓ tests/istTimes.test.ts > IST times (TB-23) > search accepts IST day boundaries and compares them as instants 3ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > lists migrations numbered 1..n, with the latest version equal to their count 4ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > creates a new database at the latest version with every table 24ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > adopts a database created before migrations existed without losing data 22ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > is safe to run again and again 33ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > with future migrations > applies only pending migrations, in order, and keeps existing rows 24ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > with future migrations > applies every pending migration in one run, from a legacy database 23ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > with future migrations > rolls back a failing migration completely, keeping earlier ones 17ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > with future migrations > rejects migrations that are not numbered 1, 2, 3, … 13ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > migration 2: events with bookings cannot be deleted > blocks deleting an event with bookings at the database level, keeping the bookings 23ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > migration 2: events with bookings cannot be deleted > still allows deleting an event without bookings 22ms
 ✓ tests/migrations.test.ts > database migrations (PRAGMA user_version) > refuses to open a database newer than this code, and leaves it untouched 20ms
 ✓ tests/health.test.ts > GET /api/health > returns 200 with the database status, without a token (AC1) 49ms
 ✓ tests/health.test.ts > GET /api/health > returns 503 when the database connection is closed, and logs why 14ms
 ✓ tests/health.test.ts > GET /api/health > returns 503 when the schema is missing (e.g. an empty or wrong database file) 12ms

 Test Files  23 passed (23)
      Tests  404 passed (404)
   Start at  22:31:18
   Duration  6.55s (transform 1.05s, setup 0ms, collect 14.98s, tests 37.95s, environment 7ms, prepare 4.44s)

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |   98.14 |    93.76 |   98.28 |   98.14 |                   
 src               |     100 |    96.59 |     100 |     100 |                   
  app.ts           |     100 |      100 |     100 |     100 |                   
  config.ts        |     100 |       96 |     100 |     100 | 46,73,178         
 src/db            |   95.43 |    89.47 |     100 |   95.43 |                   
  backup.ts        |   91.66 |    84.84 |     100 |   91.66 | ...,62-63,122-125 
  connection.ts    |     100 |      100 |     100 |     100 |                   
  migrations.ts    |     100 |    94.73 |     100 |     100 | 109               
  schema.ts        |     100 |      100 |     100 |     100 |                   
 src/domain        |     100 |      100 |     100 |     100 |                   
  clock.ts         |     100 |      100 |     100 |     100 |                   
  limits.ts        |     100 |      100 |     100 |     100 |                   
  money.ts         |     100 |      100 |     100 |     100 |                   
  types.ts         |     100 |      100 |     100 |     100 |                   
 src/http          |   98.07 |    94.19 |   97.82 |   98.07 |                   
  auth.ts          |     100 |    95.45 |     100 |     100 | 77                
  errors.ts        |   94.11 |    91.66 |     100 |   94.11 | 72-74             
  health.ts        |     100 |      100 |     100 |     100 |                   
  presenters.ts    |     100 |      100 |     100 |     100 |                   
  rateLimit.ts     |     100 |    93.33 |     100 |     100 | 71,113            
  ...estLogging.ts |   94.44 |    89.47 |      75 |   94.44 | 52-53             
  ...ityHeaders.ts |     100 |      100 |     100 |     100 |                   
  ...ionCookies.ts |   94.28 |    92.85 |     100 |   94.28 | 60-61             
  ...icFrontend.ts |     100 |      100 |     100 |     100 |                   
  validation.ts    |     100 |    94.73 |     100 |     100 | 21                
 src/repositories  |   98.89 |    98.46 |   97.56 |   98.89 |                   
  ...Repository.ts |   96.62 |    94.44 |    92.3 |   96.62 | 94-96             
  ...Repository.ts |     100 |      100 |     100 |     100 |                   
  ...Repository.ts |     100 |      100 |     100 |     100 |                   
  ...Repository.ts |     100 |      100 |     100 |     100 |                   
 src/routes        |     100 |    94.21 |     100 |     100 |                   
  authRoutes.ts    |     100 |    92.59 |     100 |     100 | 12                
  bookingRoutes.ts |     100 |      100 |     100 |     100 |                   
  eventRoutes.ts   |     100 |    85.71 |     100 |     100 | 54,60,75,90       
  schemas.ts       |     100 |    98.41 |     100 |     100 | 153               
 src/scripts       |     100 |      100 |     100 |     100 |                   
  seedData.ts      |     100 |      100 |     100 |     100 |                   
 src/services      |    95.6 |    90.68 |   97.72 |    95.6 |                   
  authService.ts   |   96.96 |    89.74 |     100 |   96.96 | 82-84             
  ...ingService.ts |   97.89 |    91.83 |     100 |   97.89 | 130-131           
  eventService.ts  |   91.15 |    94.23 |   94.73 |   91.15 | ...04-106,133-135 
  ...wordHasher.ts |   98.24 |    80.95 |     100 |   98.24 | 13                
-------------------|---------|----------|---------|---------|-------------------
```

## Frontend (`frontend/`)

```text

 RUN  v3.2.7 <repo>/frontend
      Coverage enabled with v8

 ✓ src/pages/filterValidation.test.tsx > validateFilters > accepts empty and valid filters 3ms
 ✓ src/pages/filterValidation.test.tsx > validateFilters > reports every problem together 1ms
 ✓ src/pages/urlFilters.test.tsx > parsing and writing the address > round-trips every filter in a fixed order 5ms
 ✓ src/pages/urlFilters.test.tsx > parsing and writing the address > treats the address as untrusted: drops unknown, malformed and invalid values 4ms
 ✓ src/admin/multipleErrors.test.tsx > ApiError.fieldErrorsFor > maps details to readable messages per field and flags unknown fields 3ms
 ✓ src/pages/eventsStates.test.tsx > loading and empty states (TB-16) > no filters and no events: says there are none yet (admins get a link to create one) 263ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > greets the user and lists upcoming events from /api/events 361ms
 ✓ src/pages/urlFilters.test.tsx > Events page and the address > a shared or reloaded URL restores the filters and searches with them 350ms
 ✓ src/pages/urlFilters.test.tsx > Events page and the address > cleans unsafe parameters out of the address without adding a history entry 70ms
 ✓ src/pages/failureRecovery.test.tsx > Events page > backend down: a friendly message and Try again, which loads the events 406ms
 ✓ src/pages/failureRecovery.test.tsx > Events page > a server error shows the generic message and a reference, not server details 73ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > checks the latest availability first: Confirm waits, then the limits follow the server's seats 554ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > an event that sold out meanwhile can't be booked: no quantity, no Confirm 52ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > reuses the pending key, so the server returns the first booking instead of booking twice 592ms
 ✓ src/pages/failureRecovery.test.tsx > Events page > an unexpected (non-API) error shows the page's own message, never its raw text 52ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > shows the latest price, and says it changed 81ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > counts the customer's own tickets: with 7 held, at most 3 more 65ms
 ✓ src/a11y/accessibility.test.tsx > dialogs (TB-07) > names and describes itself, focuses the first field, traps Tab and restores focus on close 512ms
stderr | src/pages/filterValidation.test.tsx > Events page filters > min above max: field error, no request, results kept; fixing it searches
An update to EventsPage inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act

 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > with tickets held and few seats left, shows both, and the smaller one is the maximum 59ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > a customer at the 10-ticket limit can't book more 36ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > searches through /api/events/search once typing pauses 633ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > keeps reusing it through several uncertain attempts (no connection, timeout, 5xx) 386ms
 ✓ src/a11y/accessibility.test.tsx > dialogs (TB-07) > the backdrop closes it; nothing closes it while a request runs 261ms
 ✓ src/pages/failureRecovery.test.tsx > Events page > a failed refresh after a successful booking keeps the list and offers Try again (the booking isn't repeated) 367ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > never more than 10 per booking, even with plenty of seats 295ms
 ✓ src/a11y/accessibility.test.tsx > dialogs (TB-07) > asks before discarding unsaved changes 212ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > a deleted event says it is no longer available 99ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > an event that has started can't be booked 54ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > logs in, stores the session and opens the dashboard 1041ms
 ✓ src/pages/eventsStates.test.tsx > loading and empty states (TB-16) > filters that match nothing: says so and offers Clear filters, which brings the list back 1023ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > forgets the key once the booking is confirmed: booking the event again on purpose makes a new booking 409ms
 ✓ src/components/bookingAvailability.test.tsx > refresh when the dialog opens > if the check fails, says the numbers may be out of date, still allows booking, and can check again 78ms
 ✓ src/pages/failureRecovery.test.tsx > Events page > when the server replays an earlier booking, the toast says no new booking was made 375ms
 ✓ src/pages/urlFilters.test.tsx > Events page and the address > typing a search writes it to the address once per pause, refining replaces instead of adding entries 956ms
 ✓ src/a11y/accessibility.test.tsx > dialogs (TB-07) > the event form: unchanged closes at once, edited asks first, and Cancel follows the same rule 356ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > forgets the key after a definite refusal (nothing was booked) 220ms
 ✓ src/a11y/accessibility.test.tsx > dialogs (TB-07) > a submitting form cannot be dismissed 142ms
 ✓ src/a11y/accessibility.test.tsx > form errors (TB-12) > Field links its error and marks the control invalid and required, without relying on colour 8ms
 ✓ src/admin/EventForm.test.tsx > EventForm > sends a full create body with numbers and a UTC date 1753ms
 ✓ src/pages/filterValidation.test.tsx > Events page filters > min above max: field error, no request, results kept; fixing it searches 1712ms
 ✓ src/components/bookingAvailability.test.tsx > 409: someone else booked first > fewer seats than chosen: explains, refreshes, lowers the selection, and the next confirm sends a valid amount 349ms
 ✓ src/pages/eventsStates.test.tsx > loading and empty states (TB-16) > while new results load, the old ones stay with "Updating results…" (and no misleading empty state) 495ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > shows "One moment…" while sending 539ms
 ✓ src/admin/EventForm.test.tsx > EventForm > checks required fields before sending 112ms
 ✓ src/admin/multipleErrors.test.tsx > event form > shows every client-side problem at once and sends nothing 1589ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > is scoped to the event: an uncertain attempt for one event doesn't affect booking another 252ms
 ✓ src/components/bookingAvailability.test.tsx > 409: someone else booked first > the last seat went to someone else: says sold out once, and booking is no longer possible 123ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > filters by category chip and clears filters 899ms
 ✓ src/pages/failureRecovery.test.tsx > Events page > retrying a search repeats the same search 511ms
 ✓ src/a11y/accessibility.test.tsx > form errors (TB-12) > a failed submit focuses the first invalid field, and its error is its description 235ms
 ✓ src/pages/eventsStates.test.tsx > filters on phones (TB-22) > dates and prices fold under one button that keeps their values and counts them 271ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > is scoped to the customer: another account in the same tab gets its own key 251ms
 ✓ src/a11y/accessibility.test.tsx > form errors (TB-12) > server field errors also move focus to the first one 154ms
 ✓ src/components/bookingAvailability.test.tsx > 409: someone else booked first > per-customer limit reached elsewhere (e.g. another tab): uses the server's numbers to cap the selection 284ms
 ✓ src/pages/failureRecovery.test.tsx > Booking dialog > after a failure whose outcome is unknown, Confirm again re-sends the SAME request key (no double booking) 278ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > survives a page reload (kept in sessionStorage, which holds only the random key) 126ms
stderr | src/pages/filterValidation.test.tsx > Events page filters > end date before start date: error, not sent
An update to EventsPage inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act

 ✓ src/pages/urlFilters.test.tsx > Events page and the address > Back and Forward step through filter changes and update the page 983ms
 ✓ src/pages/failureRecovery.test.tsx > Booking dialog > each new booking dialog uses a new key (booking again on purpose isn't blocked) 203ms
 ✓ src/pages/eventsStates.test.tsx > filters on phones (TB-22) > opens by itself when a folded filter has an error 359ms
 ✓ src/a11y/accessibility.test.tsx > cancellation (TB-20) > labels name the event, focus moves into the question and back, and Escape keeps the booking 270ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > shows the server error in an alert for wrong credentials 668ms
 ✓ src/components/bookingAvailability.test.tsx > 409: someone else booked first > after a 409 the next attempt uses a fresh Idempotency-Key (TB-05 unchanged) 344ms
 ✓ src/pages/failureRecovery.test.tsx > Booking dialog > a timeout also explains that confirming again is safe 122ms
 ✓ src/a11y/accessibility.test.tsx > cancellation (TB-20) > sends one request however often "Yes, cancel" is pressed, then focuses the cancelled ticket 238ms
 ✓ src/a11y/accessibility.test.tsx > page structure (TB-21) > each page sets its title and has one h1; the login h1 is visible at every width 17ms
 ✓ src/pages/failureRecovery.test.tsx > Booking dialog > a definite refusal (sold out) shows just the server's message 110ms
 ✓ src/pages/failureRecovery.test.tsx > My bookings page > load failure: friendly message and Try again 92ms
stderr | src/pages/urlFilters.test.tsx > Events page and the address > invalid filters never reach the address
An update to EventsPage inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act

 ✓ src/pages/filterValidation.test.tsx > Events page filters > end date before start date: error, not sent 1014ms
 ✓ src/components/bookingAvailability.test.tsx > repeated submissions > double-clicking Confirm or pressing Enter while booking sends one request 245ms
 ✓ src/a11y/accessibility.test.tsx > page structure (TB-21) > signed-in pages: skip link to #main, landmarks, a title, and headings in order 103ms
 ✓ src/a11y/accessibility.test.tsx > page structure (TB-21) > the events page has an h2 above the event cards 89ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > ignores responses for out-of-date filters 925ms
 ✓ src/pages/failureRecovery.test.tsx > My bookings page > cancel with an unknown outcome: explains, refreshes the list, and never cancels again by itself 154ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > the full scenario on the Events page: lost answer, close, reopen, confirm → the first booking comes back, no second booking 717ms
 ✓ src/components/bookingAvailability.test.tsx > the Events page around the dialog > updates the card behind the dialog with the fresh seats, and reloads the list when the dialog closes 297ms
 ✓ src/pages/urlFilters.test.tsx > Events page and the address > invalid filters never reach the address 631ms
stderr | src/pages/filterValidation.test.tsx > Events page filters > a negative price is refused before sending
An update to EventsPage inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act

 ✓ src/pages/failureRecovery.test.tsx > My bookings page > cancel that fails while still confirmed: the message says trying again is safe 216ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > checks the password length under the field before registering 662ms
 ✓ src/admin/EventForm.test.tsx > EventForm > shows a duplicate code from the server under the code field (E10) 1408ms
 ✓ src/pages/failureRecovery.test.tsx > My bookings page > "already cancelled" (an earlier attempt went through) refreshes the list instead of looking like a failure 188ms
 ✓ src/admin/multipleErrors.test.tsx > event form > several server errors land under their fields together; fixing one clears only that one 1456ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > reopened with a different ticket count: the server refuses (409), explains, and the next confirm is a new booking 406ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > shows the empty state when nothing matches (E22) 518ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > shows the server message when loading fails (E26) 48ms
 ✓ src/pages/failureRecovery.test.tsx > Admin page > load failure: friendly message and Try again 95ms
 ✓ src/pages/filterValidation.test.tsx > Events page filters > a negative price is refused before sending 662ms
 ✓ src/pages/urlFilters.test.tsx > Events page and the address > Clear filters empties the address and shows the full list 454ms
 ✓ src/pages/failureRecovery.test.tsx > Admin page > a failed refresh after a successful action keeps the table and offers Try again; the action isn't repeated 273ms
 ✓ src/components/bookingReopen.test.tsx > reopening the booking dialog after a lost answer > if the earlier booking was cancelled meanwhile, says so, books nothing by itself, and the next confirm books anew 389ms
 ✓ src/admin/EventForm.test.tsx > EventForm > on edit, has no seats field and sends only what changed 546ms
 ✓ src/admin/EventForm.test.tsx > EventForm > says so when nothing has changed 85ms
 ✓ src/pages/failureRecovery.test.tsx > Admin page > add seats with an unknown outcome: warns, refreshes the seat count in the dialog, and doesn't add again by itself 210ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > books tickets, shows a toast and refreshes the list (S1) 564ms
 ✓ src/pages/EventsPage.test.tsx > EventsPage > turns date filters into whole IST days, in any browser time zone (TB-23) 1ms
 ✓ src/pages/filterValidation.test.tsx > Events page filters > a failed filter request keeps the earlier results with Try again 579ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > shows server field errors under their fields 852ms
 ✓ src/pages/failureRecovery.test.tsx > Admin page > deleting an event that is already gone (404 after a lost answer) closes the dialog with a note 265ms
 ✓ src/pages/failureRecovery.test.tsx > Admin page > the booking check before deleting can be retried 188ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > lists events with "Sold out" for empty ones 129ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > includes past events through the search endpoint when ticked 232ms
 ✓ src/admin/multipleErrors.test.tsx > event form > a detail for a field the form lacks also shows the overall message 1507ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > shows a duplicate-email conflict in the alert box 982ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > links between login and register 94ms
 ✓ src/pages/filterValidation.test.tsx > Events page filters > Clear filters restores the complete list (and clears field errors) 1125ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > adds seats (default 50) and confirms with a toast 354ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > keeps the stepper between 1 and the seats left (AC19) 298ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > deleting an event > deletes an event without bookings only after confirmation 235ms
 ✓ src/pages/pagination.test.tsx > helpers > reads and writes the page safely 4ms
 ✓ src/pages/pagination.test.tsx > helpers > page numbers: first, last and neighbours, with gaps 2ms
 ✓ src/pages/pagination.test.tsx > helpers > an array (older server) is one page 0ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > deleting an event > does not offer Delete until the booking check has finished 171ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > deleting an event > explains why an event with bookings cannot be deleted, with the counts 221ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > caps a booking at 10 tickets even when more seats are left 667ms
 ✓ src/pages/failureRecovery.test.tsx > Admin page > creating an event with an unknown outcome refreshes the list and explains why saving again can't duplicate it 1546ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > deleting an event > treats cancelled bookings as records that block deletion 157ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > explains a login rate limit (429) and lets the user try again later 884ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > blocks a typed value above the maximum 180ms
 ✓ src/auth/sessionConsistency.test.tsx > start-up check > an expired or revoked session (401 from /me): logged out, sent to log in, told why 306ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > deleting an event > switches to the explanation when someone books while the dialog is open 211ms
 ✓ src/auth/sessionConsistency.test.tsx > start-up check > admin rights removed since last visit: the role is refreshed and the admin page refused with a note 121ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > splits bookings into "Coming up" and "Past and cancelled" 230ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > offers Cancel only for confirmed bookings of future events 63ms
stderr | src/auth/sessionConsistency.test.tsx > during use > a 403 while signed in re-checks the role with the server
An update to AuthProvider inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act

stderr | src/auth/sessionConsistency.test.tsx > during use > a 403 while signed in re-checks the role with the server
An update to AuthProvider inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act

 ✓ src/pages/pagination.test.tsx > events pages (TB-27) > asks for one page, shows the total and moves through pages with the address 1005ms
 ✓ src/auth/sessionConsistency.test.tsx > start-up check > a name change is picked up; offline keeps the remembered user 130ms
 ✓ src/auth/sessionConsistency.test.tsx > during use > a 401 on any request ends the session with the "session ended" message 4ms
 ✓ src/auth/sessionConsistency.test.tsx > during use > logging out on purpose shows no "session ended" message 0ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > shows the price breakdown and books the chosen number 335ms
 ✓ src/admin/multipleErrors.test.tsx > event form > an unexpected server error is a general message, never a field error 1555ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > stored session > keeps only the user profile, never a token 11ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > stored session > removes a token saved by an older version and treats it as logged out 1ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > stored session > reads the CSRF token from its cookie 5ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > stored session > over HTTPS reads the __Host- CSRF cookie, preferring it to an unprefixed one a subdomain could plant 3ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > API client > never sends an Authorization header: the HttpOnly cookie authenticates 7ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > API client > sends the CSRF token on every change 2ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > API client > a 401 while signed in logs the user out 3ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > API client > shows the server's CSRF message instead of failing silently 2ms
 ✓ src/auth/sessionConsistency.test.tsx > during use > a 403 while signed in re-checks the role with the server 106ms
 ✓ src/auth/sessionConsistency.test.tsx > during use > coming back to the tab re-checks, at most every 30 seconds 58ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > deleting an event > still lets the admin try when the booking check fails (the API enforces the rule) 263ms
 ✓ src/pages/pagination.test.tsx > events pages (TB-27) > a reload or shared link opens that page 94ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > cancels after a second "Yes, cancel" click and moves the ticket (S4) 214ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > start-up check > logs out a remembered user whose session the server no longer accepts 287ms
 ✓ src/auth/sessionConsistency.test.tsx > other tabs > logging out in another tab logs this one out and says so 55ms
 ✓ src/auth/sessionConsistency.test.tsx > other tabs > logging in in another tab signs this one in (the login page moves on) 71ms
 ✓ src/admin/adminResponsive.test.tsx > admin events list (TB-15) > phones: one card per event with booked seats, seats left and all three actions 246ms
 ✓ src/auth/sessionConsistency.test.tsx > other tabs > switching to an admin account in another tab is followed here 76ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > start-up check > keeps a valid session and picks up changes from the server 61ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > start-up check > stays signed in when the server can't be reached 47ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > start-up check > doesn't call the server when nobody is remembered 22ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > "Keep it" backs out without cancelling 172ms
 ✓ src/admin/adminResponsive.test.tsx > admin events list (TB-15) > wider screens: a table with a Booked column 92ms
 ✓ src/auth/sessionConsistency.test.tsx > other tabs > other keys and a corrupt value from another tab are handled safely 80ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > explains the per-customer limit when the server refuses (tickets already held) 419ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > shows a refusal from the server on the ticket 158ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > logout > revokes the session on the server (with the CSRF token), then shows the login screen 178ms
 ✓ src/pages/MyBookingsPage.test.tsx > MyBookingsPage > shows an empty state with a way to find events 62ms
 ✓ src/admin/adminResponsive.test.tsx > admin events list (TB-15) > if the counts fail, the list still works and shows "—" 199ms
 ✓ src/pages/AuthPage.test.tsx > AuthPage > explains a registration rate limit (429) 967ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > shows a refusal from the server inside the dialog 185ms
 ✓ src/admin/adminResponsive.test.tsx > admin events list (TB-15) > empty list: different words for "no upcoming events" and "no events at all" 78ms
 ✓ src/auth/sessionSecurity.test.tsx > browser session security (TB-17) > logout > still signs out of this browser if the server can't be reached 154ms
 ✓ src/pages/pagination.test.tsx > events pages (TB-27) > new filters go back to page 1, with one request (not one for the old page too) 657ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > opens the edit form prefilled and saves changes 812ms
 ✓ src/components/BookingDialog.test.tsx > BookingDialog > closes with "Not now", Escape or a click on the backdrop 217ms
 ✓ src/pages/pagination.test.tsx > events pages (TB-27) > a page that no longer exists shows the last page instead of an empty list 119ms
 ✓ src/pages/pagination.test.tsx > events pages (TB-27) > one page of results: no page controls 78ms
 ✓ src/admin/multipleErrors.test.tsx > registration form > shows all problems together, and a taken email under the email field 887ms
 ✓ src/admin/AdminPage.test.tsx > AdminPage > closes a dialog with Escape 165ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > sends logged-out visitors to the login screen 209ms
stderr | src/auth/RequireAuth.test.tsx > route guards > logs out automatically when the session is cleared (e.g. after a 401)
An update to AuthProvider inside a test was not wrapped in act(...).

When testing, code that causes React state updates should be wrapped into act(...):

act(() => {
  /* fire events that update state */
});
/* assert on the output */

This ensures that you're testing the behavior the user would see in the browser. Learn more at https://react.dev/link/wrap-tests-with-act

 ✓ src/auth/RequireAuth.test.tsx > route guards > redirects a customer away from /admin to the events dashboard (S5) 105ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > lets an admin open /admin and shows the ADMIN tag 46ms
 ✓ src/pages/pagination.test.tsx > admin pages (TB-27) > pages the admin list and asks for counts only for the events shown 517ms
 ✓ src/auth/sessionConsistency.test.tsx > other tabs > never stores a token in localStorage, only the profile 1012ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > logs out automatically when the session is cleared (e.g. after a 401) 132ms
 ✓ src/auth/RequireAuth.test.tsx > route guards > shows a 404 page for unknown routes 12ms
 ✓ src/components/EventCard.test.tsx > EventCard > shows the event details and an enabled Book button 171ms
 ✓ src/components/EventCard.test.tsx > EventCard > disables the button with "Sold out" when no seats are left (AC19) 20ms
 ✓ src/components/EventCard.test.tsx > EventCard > disables the button with "Already started" for an event that has begun (AC19) 10ms
 ✓ src/components/EventCard.test.tsx > EventCard > warns when 10 or fewer seats remain (N2) 7ms
 ✓ src/components/EventCard.test.tsx > full descriptions (TB-10) > a long description can be expanded and collapsed, with line breaks kept 76ms
 ✓ src/components/EventCard.test.tsx > full descriptions (TB-10) > a short description shows whole, with no toggle 9ms
 ✓ src/lib/format.test.ts > formatPrice > shows whole rupees without decimals and Indian grouping 4ms
 ✓ src/lib/format.test.ts > formatPrice > shows paise with two decimals 1ms
 ✓ src/lib/format.test.ts > seatsNote > describes plenty, few, one and none 1ms
 ✓ src/lib/format.test.ts > small helpers > pluralizes 0ms
 ✓ src/lib/format.test.ts > small helpers > pads booking references 0ms
 ✓ src/lib/format.test.ts > small helpers > takes the first name 0ms
 ✓ src/lib/format.test.ts > small helpers > knows when an event has started 0ms
 ✓ src/lib/format.test.ts > Indian Standard Time (TB-23) > shows UTC instants in IST with the label 0ms
 ✓ src/lib/format.test.ts > Indian Standard Time (TB-23) > crosses midnight and the year boundary at 18:30 UTC 0ms
 ✓ src/lib/format.test.ts > Indian Standard Time (TB-23) > reads and writes datetime-local values as IST, exactly 1ms
 ✓ src/lib/format.test.ts > Indian Standard Time (TB-23) > editing an event without touching the time keeps the stored instant 0ms
 ✓ src/lib/format.test.ts > Indian Standard Time (TB-23) > rejects empty, malformed and impossible dates 0ms
 ✓ src/lib/format.test.ts > Indian Standard Time (TB-23) > a filter day is a whole IST day 0ms
 ✓ src/lib/format.test.ts > Indian Standard Time (TB-23) > today's IST date can be ahead of UTC's 0ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > backend unreachable (fetch fails): friendly message, retryable, outcome unknown 4ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > no answer in time: aborts and reports a timeout instead of spinning forever 33ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > 502 from a proxy or a down API: "temporarily unavailable", no raw page 5ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > 503 from a proxy or a down API: "temporarily unavailable", no raw page 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > 504 from a proxy or a down API: "temporarily unavailable", no raw page 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > 500 from a proxy or a down API: "temporarily unavailable", no raw page 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > 503 from a proxy or a down API: "temporarily unavailable", no raw page 3ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > an API 500: generic message with a support reference, never the server text 10ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > API refusals (4xx) keep their user-facing message and field details 3ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > a 4xx that isn't the API's JSON (e.g. a proxy's 413 page) gets a generic message 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > a 4xx JSON without a usable message gets the generic one 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > a success status with an HTML page instead of JSON (misrouted /api) counts as unavailable 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > a connection that drops while the body arrives is a network error 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > successful requests are unchanged: JSON in, JSON out; 204 is undefined 3ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > errorMessage never shows the raw text of unexpected errors 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > bookEvent sends its Idempotency-Key, so a retry can't book twice 1ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > a 409 for the per-customer limit carries its numbers; malformed numbers are ignored 2ms
 ✓ src/api/client.test.ts > API client failures (TB-05) > bookEvent reports whether the server replayed an earlier booking (Idempotent-Replayed) 2ms
 ✓ src/components/Toast.test.tsx > toasts (TB-24) > is announced in a polite live region and the link opens My bookings 167ms
 ✓ src/components/Toast.test.tsx > toasts (TB-24) > dismisses itself after a while 17ms
 ✓ src/components/Toast.test.tsx > toasts (TB-24) > pauses while hovered and resumes with the time it had left 15ms
 ✓ src/components/Toast.test.tsx > toasts (TB-24) > pauses while focus is inside (keyboard users), and Escape or ✕ dismisses it 31ms

 Test Files  23 passed (23)
      Tests  217 passed (217)
   Start at  22:31:27
   Duration  11.88s (transform 1.95s, setup 4.20s, collect 13.31s, tests 60.80s, environment 24.93s, prepare 4.85s)

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s 
-------------------|---------|----------|---------|---------|-------------------
All files          |    97.5 |    93.28 |   92.79 |    97.5 |                   
 src               |     100 |      100 |     100 |     100 |                   
  App.tsx          |     100 |      100 |     100 |     100 |                   
 src/admin         |   96.52 |    90.39 |   95.34 |   96.52 |                   
  AdminDialogs.tsx |   92.63 |    86.66 |    87.5 |   92.63 | ...4-55,77-79,156 
  AdminPage.tsx    |    97.7 |     95.4 |     100 |    97.7 | 53-55,94-96       
  EventForm.tsx    |   98.33 |    87.62 |   92.85 |   98.33 | 75,177,181-182    
 src/api           |   91.35 |    97.43 |   65.51 |   91.35 |                   
  client.ts        |   93.87 |    98.09 |   91.66 |   93.87 | 60-65,186-188     
  endpoints.ts     |   81.08 |    91.66 |   47.05 |   81.08 | 19,34-39          
  types.ts         |     100 |      100 |     100 |     100 |                   
 src/auth          |   97.82 |    94.62 |     100 |   97.82 |                   
  AuthContext.tsx  |   98.55 |    94.59 |     100 |   98.55 | 73                
  RequireAuth.tsx  |     100 |    88.88 |     100 |     100 | 31                
  session.ts       |   96.66 |    95.74 |     100 |   96.66 | 29,96-97          
 src/components    |   98.42 |    92.39 |   95.65 |   98.42 |                   
  ...ingDialog.tsx |   99.61 |    93.54 |      90 |   99.61 | 188               
  Dialog.tsx       |    96.4 |    86.79 |     100 |    96.4 | 112,125-128       
  EventCard.tsx    |     100 |      100 |     100 |     100 |                   
  Pagination.tsx   |   95.23 |    92.85 |     100 |   95.23 | 33-35             
  Toast.tsx        |   96.19 |    90.32 |   91.66 |   96.19 | 104-107           
  ui.tsx           |     100 |     93.1 |     100 |     100 | 52,181            
 src/lib           |   92.22 |    93.68 |   96.96 |   92.22 |                   
  categories.ts    |     100 |      100 |     100 |     100 |                   
  format.ts        |     100 |    93.18 |     100 |     100 | 97,109,117        
  hooks.ts         |    85.1 |      100 |   85.71 |    85.1 | 15-21             
  paging.ts        |     100 |      100 |     100 |     100 |                   
  ...ngBookings.ts |   86.11 |    84.61 |     100 |   86.11 | 28-29,37-39       
  requestKey.ts    |      40 |       50 |     100 |      40 | 7-9               
 src/pages         |   99.77 |       94 |   98.03 |   99.77 |                   
  AppShell.tsx     |     100 |      100 |     100 |     100 |                   
  AuthPage.tsx     |     100 |    92.64 |     100 |     100 | 20,22,24-25,86    
  EventsPage.tsx   |     100 |       96 |   96.55 |     100 | ...88,313,345,435 
  ...kingsPage.tsx |   99.22 |    89.18 |     100 |   99.22 | 216-217           
  NotFoundPage.tsx |     100 |      100 |     100 |     100 |                   
-------------------|---------|----------|---------|---------|-------------------
```
