import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bearer, createAdmin, createEvent, createTestContext, getEvent, registerUser, type Session, type TestContext } from './helpers';

/**
 * TB-05: the web app sends an Idempotency-Key with each booking attempt, so retrying
 * after a lost response (network drop, proxy timeout) can never book twice.
 */
describe('booking retries with Idempotency-Key (TB-05)', () => {
  let ctx: TestContext;
  let admin: Session;
  let customer: Session;
  beforeEach(async () => {
    ctx = createTestContext();
    admin = await createAdmin(ctx);
    customer = await registerUser(ctx.app);
  });
  afterEach(() => ctx.close());

  const KEY = '3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b';

  const bookWithKey = (eventId: number, tickets: number, key: string | null = KEY, session = customer) => {
    const req = request(ctx.app).post(`/api/events/${eventId}/book`).set('Authorization', bearer(session));
    if (key !== null) req.set('Idempotency-Key', key);
    return req.send({ tickets });
  };

  const bookingCount = () => (ctx.db.prepare('SELECT COUNT(*) AS n FROM bookings').get() as { n: number }).n;

  it('a retry of a booking that already succeeded returns the same booking and takes no more seats', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });

    const first = await bookWithKey(event.id, 2);
    const retry = await bookWithKey(event.id, 2);

    expect(first.status).toBe(201);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(retry.status).toBe(200);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(retry.body).toEqual(first.body);
    expect(bookingCount()).toBe(1);
    expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(48);
  });

  it('parallel retries with the same key create exactly one booking', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    const results = await Promise.all(Array.from({ length: 5 }, () => bookWithKey(event.id, 3)));

    expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(results.map((r) => r.body.id)).size).toBe(1);
    expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(47);
  });

  it('replays even when the original booking now makes the limit or seat checks fail', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 10 });
    expect((await bookWithKey(event.id, 10)).status).toBe(201); // sold out, and at the 10-ticket limit
    const retry = await bookWithKey(event.id, 10);
    expect(retry.status).toBe(200);
    expect(bookingCount()).toBe(1);
  });

  it('different keys are different bookings (booking again on purpose still works)', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    expect((await bookWithKey(event.id, 1, 'attempt-one-key')).status).toBe(201);
    expect((await bookWithKey(event.id, 1, 'attempt-two-key')).status).toBe(201);
    expect(bookingCount()).toBe(2);
  });

  it('requests without a key behave exactly as before', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    expect((await bookWithKey(event.id, 1, null)).status).toBe(201);
    expect((await bookWithKey(event.id, 1, null)).status).toBe(201);
    expect(bookingCount()).toBe(2);
  });

  it('refuses to reuse a key for a different booking, and explains what already happened', async () => {
    const event = await createEvent(ctx, admin, { name: 'Rock Night', seatsAvailable: 50 });
    const other = await createEvent(ctx, admin, { seatsAvailable: 50 });
    await bookWithKey(event.id, 2);

    for (const res of [await bookWithKey(event.id, 3), await bookWithKey(other.id, 2)]) {
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('This booking request was already completed (2 tickets for Rock Night). Check My bookings before booking again.');
    }
    expect(bookingCount()).toBe(1);
  });

  it('lost response, dialog closed and reopened, same key sent again: the first booking comes back and My bookings shows one', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    const created = await bookWithKey(event.id, 2); // the browser never sees this answer
    expect(created.status).toBe(201);

    const reopened = await bookWithKey(event.id, 2); // the reopened dialog re-sends the pending key
    expect(reopened.status).toBe(200);
    expect(reopened.headers['idempotent-replayed']).toBe('true');
    expect(reopened.body).toEqual(created.body);

    const mine = await request(ctx.app).get('/api/bookings/me').set('Authorization', bearer(customer));
    expect(mine.body.map((b: { id: number }) => b.id)).toEqual([created.body.id]);
    expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(48);
  });

  it('legitimate extra bookings with new keys still work up to the 10-ticket limit; replays never count twice', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    expect((await bookWithKey(event.id, 4, 'first-booking-key')).status).toBe(201);
    expect((await bookWithKey(event.id, 4, 'first-booking-key')).status).toBe(200); // a retry, not 8 tickets
    expect((await bookWithKey(event.id, 4, 'second-booking-key')).status).toBe(201);
    const overLimit = await bookWithKey(event.id, 3, 'third-booking-key');
    expect(overLimit.status).toBe(409); // 4 + 4 + 3 > 10
    expect((await bookWithKey(event.id, 2, 'third-booking-key')).status).toBe(201); // the refused attempt didn't use the key
    expect(bookingCount()).toBe(3);
    expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(40);
    expect((await bookWithKey(event.id, 1, 'fourth-booking-key')).status).toBe(409); // at the limit
  });

  it('parallel requests with one key but different details: one booking, the rest replay or are refused', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    const results = await Promise.all([2, 3, 2, 4, 2].map((tickets) => bookWithKey(event.id, tickets)));
    expect(bookingCount()).toBe(1);
    const created = results.filter((r) => r.status === 201);
    expect(created).toHaveLength(1);
    for (const res of results) {
      if (res.status === 200) expect(res.body.id).toBe(created[0]!.body.id);
      else if (res.status !== 201) expect(res.status).toBe(409);
    }
    const booked = created[0]!.body.tickets as number;
    expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(50 - booked);
  });

  it('cancellation is unchanged for a replayed booking: cancels once, seats come back once, a later replay doesn\'t rebook', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    await bookWithKey(event.id, 3);
    const replay = await bookWithKey(event.id, 3);
    const cancel = () => request(ctx.app).post(`/api/bookings/${replay.body.id}/cancel`).set('Authorization', bearer(customer));
    expect((await cancel()).status).toBe(200);
    expect((await cancel()).status).toBe(409);
    expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(50);
    expect((await bookWithKey(event.id, 3)).body.status).toBe('cancelled');
    expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(50);
  });

  it('keys belong to one customer: another customer\'s identical key books normally', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    const someoneElse = await registerUser(ctx.app);
    await bookWithKey(event.id, 2);
    const theirs = await bookWithKey(event.id, 2, KEY, someoneElse);
    expect(theirs.status).toBe(201);
    expect(theirs.body.userId).toBe(someoneElse.user.id);
    expect(bookingCount()).toBe(2);
  });

  it('a failed attempt doesn\'t use up the key: retrying after the problem is fixed books normally', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 1 });
    expect((await bookWithKey(event.id, 2)).status).toBe(409); // only 1 seat left
    await request(ctx.app).post(`/api/events/${event.id}/add-seats`).set('Authorization', bearer(admin)).send({ seats: 5 });
    expect((await bookWithKey(event.id, 2)).status).toBe(201);
  });

  it('a cancelled booking is still the answer to its key (no surprise re-booking)', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    const first = await bookWithKey(event.id, 2);
    await request(ctx.app).post(`/api/bookings/${first.body.id}/cancel`).set('Authorization', bearer(customer));
    const retry = await bookWithKey(event.id, 2);
    expect(retry.status).toBe(200);
    expect(retry.body.status).toBe('cancelled');
    expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(50);
  });

  it.each(['short', 'has spaces in it', 'x'.repeat(101), 'bad/char/key!', ''])('rejects a malformed key %j with 400', async (key) => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    const res = await bookWithKey(event.id, 1, key);
    expect(res.status).toBe(400);
    expect(bookingCount()).toBe(0);
  });

  it('never exposes the key in the booking', async () => {
    const event = await createEvent(ctx, admin);
    const res = await bookWithKey(event.id, 1);
    expect(JSON.stringify(res.body)).not.toContain(KEY);
    const mine = await request(ctx.app).get('/api/bookings/me').set('Authorization', bearer(customer));
    expect(JSON.stringify(mine.body)).not.toContain(KEY);
  });
});
