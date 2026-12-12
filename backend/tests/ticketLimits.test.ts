import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_TICKETS_PER_BOOKING, MAX_TICKETS_PER_CUSTOMER_PER_EVENT } from '../src/domain/limits';
import { bearer, book, createAdmin, createEvent, createTestContext, getEvent, registerUser, relogin, type Session, type TestContext } from './helpers';

describe('ticket limits are enforced by the API (TB-13)', () => {
  let ctx: TestContext;
  let admin: Session;
  let customer: Session;

  beforeEach(async () => {
    ctx = createTestContext();
    admin = await createAdmin(ctx);
    customer = await registerUser(ctx.app);
  });
  afterEach(() => ctx.close());

  const seats = async (eventId: number) => (await getEvent(ctx, admin, eventId)).seatsAvailable;
  const myBookings = async (session: Session) =>
    (await request(ctx.app).get('/api/bookings/me').set('Authorization', bearer(session))).body as {
      id: number;
      tickets: number;
      status: string;
    }[];
  const cancel = (session: Session, id: number) =>
    request(ctx.app).post(`/api/bookings/${id}/cancel`).set('Authorization', bearer(session));

  it('uses 10 per booking and 10 per customer for each event', () => {
    expect(MAX_TICKETS_PER_BOOKING).toBe(10);
    expect(MAX_TICKETS_PER_CUSTOMER_PER_EVENT).toBe(10);
  });

  describe('per booking', () => {
    it.each([1, 4, 10])('books %i tickets normally and takes the seats', async (tickets) => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100, price: 500 });

      const res = await book(ctx, customer, event.id, tickets);

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ tickets, totalPrice: 500 * tickets, status: 'confirmed' });
      expect(await seats(event.id)).toBe(100 - tickets);
    });

    it.each([11, 50, 1000, 1_000_000, Number.MAX_SAFE_INTEGER])(
      'refuses %i tickets in one booking with a clear 400, changing nothing',
      async (tickets) => {
        const event = await createEvent(ctx, admin, { seatsAvailable: 2_000 });

        const res = await book(ctx, customer, event.id, tickets);

        expect(res.status).toBe(400);
        expect(res.body).toEqual({
          error: 'Invalid request - tickets: must be at most 10 per booking',
          details: [{ field: 'tickets', message: 'must be at most 10 per booking' }],
        });
        expect(await seats(event.id)).toBe(2_000);
        expect(await myBookings(customer)).toEqual([]);
      },
    );

    it.each([
      ['a numeric string', '50'],
      ['an over-limit decimal', 10.5],
      ['an array', [5, 5]],
      ['an object', { value: 50 }],
      ['a boolean', true],
      ['zero', 0],
      ['a negative number', -5],
    ])('refuses %s (frontend checks bypassed), changing nothing', async (_label, tickets) => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });

      const res = await book(ctx, customer, event.id, tickets);

      expect(res.status).toBe(400);
      expect(res.body.details[0].field).toBe('tickets');
      expect(await seats(event.id)).toBe(100);
    });

    it('refuses a huge exponent number sent as raw JSON', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });
      const res = await request(ctx.app)
        .post(`/api/events/${event.id}/book`)
        .set('Authorization', bearer(customer))
        .set('Content-Type', 'application/json')
        .send('{"tickets": 1e400}');
      expect(res.status).toBe(400);
      expect(await seats(event.id)).toBe(100);
    });

    it('ignores extra fields that try to change the limit, price, owner or ticket count', async () => {
      const other = await registerUser(ctx.app);
      const event = await createEvent(ctx, admin, { seatsAvailable: 100, price: 500 });

      const res = await request(ctx.app)
        .post(`/api/events/${event.id}/book?tickets=50`)
        .set('Authorization', bearer(customer))
        .send({ tickets: 2, maxTickets: 1000, limit: 1000, unitPrice: 1, totalPrice: 1, userId: other.user.id });

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ tickets: 2, unitPrice: 500, totalPrice: 1000 });
      expect(await myBookings(other)).toEqual([]);
      expect(await seats(event.id)).toBe(98);
    });
  });

  describe('per customer and event, across several bookings', () => {
    it('allows reaching exactly 10 across bookings, then refuses more with a 409 explaining the limit', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });
      expect((await book(ctx, customer, event.id, 6)).status).toBe(201);
      expect((await book(ctx, customer, event.id, 4)).status).toBe(201);

      const res = await book(ctx, customer, event.id, 1);

      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: "You already have 10 tickets for this event. Each customer can book up to 10, so you can't add more.",
        details: [{ field: 'tickets', message: 'at most 0 more for this event' }],
        limit: { perCustomerPerEvent: 10, alreadyBooked: 10, remaining: 0 },
      });
      expect(await seats(event.id)).toBe(90);
    });

    it('says how many more can be booked, and accepts exactly that many', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });
      await book(ctx, customer, event.id, 8);

      const tooMany = await book(ctx, customer, event.id, 3);
      expect(tooMany.status).toBe(409);
      expect(tooMany.body.error).toBe(
        'You already have 8 tickets for this event. Each customer can book up to 10, so you can add 2 more.',
      );
      expect(tooMany.body.limit).toEqual({ perCustomerPerEvent: 10, alreadyBooked: 8, remaining: 2 });
      expect(await seats(event.id)).toBe(92);

      expect((await book(ctx, customer, event.id, 2)).status).toBe(201);
      expect(await seats(event.id)).toBe(90);
    });

    it('stops ten 1-ticket requests plus one more (splitting does not get round it)', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });
      for (let i = 0; i < 10; i++) expect((await book(ctx, customer, event.id, 1)).status).toBe(201);
      expect((await book(ctx, customer, event.id, 1)).status).toBe(409);
    });

    it('holds under parallel requests: never more than 10 confirmed', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });

      const results = await Promise.all(Array.from({ length: 6 }, () => book(ctx, customer, event.id, 4)));

      expect(results.filter((r) => r.status === 201)).toHaveLength(2);
      expect(results.filter((r) => r.status === 409)).toHaveLength(4);
      expect(await seats(event.id)).toBe(92);
    });

    it('does not count cancelled bookings: cancelling frees up the allowance', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });
      const first = (await book(ctx, customer, event.id, 10)).body as { id: number };
      expect((await book(ctx, customer, event.id, 1)).status).toBe(409);

      expect((await cancel(customer, first.id)).status).toBe(200);
      expect((await book(ctx, customer, event.id, 10)).status).toBe(201);
      expect(await seats(event.id)).toBe(90);
    });

    it('is separate for each event and each customer', async () => {
      const jazz = await createEvent(ctx, admin, { seatsAvailable: 100 });
      const rock = await createEvent(ctx, admin, { seatsAvailable: 100 });
      const friend = await registerUser(ctx.app);

      expect((await book(ctx, customer, jazz.id, 10)).status).toBe(201);
      expect((await book(ctx, customer, rock.id, 10)).status).toBe(201);
      expect((await book(ctx, friend, jazz.id, 10)).status).toBe(201);
      expect(await seats(jazz.id)).toBe(80);
    });

    it('applies to admins booking for themselves too', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });
      await book(ctx, admin, event.id, 10);
      expect((await book(ctx, admin, event.id, 1)).status).toBe(409);
    });

    it('keeps bookings made before the limit, but allows no more on top', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 100 });
      ctx.db
        .prepare(
          `INSERT INTO bookings (user_id, event_id, tickets, unit_price_cents, total_price_cents, status, booked_at)
           VALUES (?, ?, 15, 100, 1500, 'confirmed', ?)`,
        )
        .run(customer.user.id, event.id, ctx.clock.now().toISOString());

      const res = await book(ctx, customer, event.id, 1);

      expect(res.status).toBe(409);
      expect(res.body.error).toBe("You already have 15 tickets for this event. Each customer can book up to 10, so you can't add more.");
      expect(res.body.limit).toEqual({ perCustomerPerEvent: 10, alreadyBooked: 15, remaining: 0 });
      expect((await myBookings(customer))[0]).toMatchObject({ tickets: 15, status: 'confirmed' });
    });
  });

  describe('alongside the existing rules', () => {
    it('still reports too few seats when within the limit', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 3 });
      const res = await book(ctx, customer, event.id, 5);
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Only 3 seats left for this event');
    });

    it('still refuses a started event first', async () => {
      const event = await createEvent(ctx, admin, { startsAt: ctx.clock.inDays(0.1) });
      await book(ctx, customer, event.id, 10);
      ctx.clock.advance(3 * 60 * 60 * 1000);
      const res = await book(ctx, await relogin(ctx, customer), event.id, 1); // token expired after the jump
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('This event has already started, so it can no longer be booked');
    });
  });
});
