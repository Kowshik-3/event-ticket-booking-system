import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  bearer,
  book,
  createAdmin,
  createEvent,
  createTestContext,
  getEvent,
  registerUser,
  relogin,
  type Session,
  type TestContext,
} from './helpers';

describe('booking tickets — POST /api/events/:id/book', () => {
  let ctx: TestContext;
  let admin: Session;
  let customer: Session;

  beforeEach(async () => {
    ctx = createTestContext();
    admin = await createAdmin(ctx);
    customer = await registerUser(ctx.app);
  });
  afterEach(() => ctx.close());

  it('books tickets at the current price and takes the seats (AC10)', async () => {
    const event = await createEvent(ctx, admin, { price: 1499.5, seatsAvailable: 120 });

    const res = await book(ctx, customer, event.id, 3);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(Number),
      userId: customer.user.id,
      eventId: event.id,
      tickets: 3,
      unitPrice: 1499.5,
      totalPrice: 4498.5,
      status: 'confirmed',
      bookedAt: ctx.clock.now().toISOString(),
      cancelledAt: null,
      event: {
        id: event.id,
        code: event.code,
        name: 'Rock Night',
        venue: 'Stadium Arena, Mumbai',
        category: 'concert',
        startsAt: event.startsAt,
      },
    });
    expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(117);
  });

  it('stores the total in paise without floating-point error (L7)', async () => {
    const event = await createEvent(ctx, admin, { price: 0.1 });
    const res = await book(ctx, customer, event.id, 3);
    expect(res.body.totalPrice).toBe(0.3);
    const row = ctx.db.prepare('SELECT total_price_cents FROM bookings WHERE id = ?').get(res.body.id) as {
      total_price_cents: number;
    };
    expect(row.total_price_cents).toBe(30);
  });

  it('lets an admin book like any customer', async () => {
    const event = await createEvent(ctx, admin);
    expect((await book(ctx, admin, event.id, 1)).status).toBe(201);
  });

  it.each([0, -2, 1.5, '2', null, 1001])('rejects tickets=%j with 400 and leaves seats unchanged (AC11)', async (tickets) => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 120 });
    const res = await book(ctx, customer, event.id, tickets);

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('tickets');
    expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(120);
  });

  it('rejects a missing tickets field with 400 (AC11)', async () => {
    const event = await createEvent(ctx, admin);
    const res = await request(ctx.app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', bearer(customer))
      .send({});
    expect(res.status).toBe(400);
    expect(res.body.details[0].field).toBe('tickets');
  });

  it('rejects a body that is not JSON with 400 (E2)', async () => {
    const event = await createEvent(ctx, admin);
    const res = await request(ctx.app)
      .post(`/api/events/${event.id}/book`)
      .set('Authorization', bearer(customer))
      .set('Content-Type', 'application/json')
      .send('{"tickets": 2');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Request body is not valid JSON');
  });

  it('refuses more tickets than seats left with 409 (AC12, E15)', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 3 });
    const res = await book(ctx, customer, event.id, 4);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('Only 3 seats left for this event');
    expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(3);
  });

  it('uses the singular for one seat', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 1 });
    const res = await book(ctx, customer, event.id, 2);
    expect(res.body.error).toBe('Only 1 seat left for this event');
  });

  it('refuses a sold-out event with 409 (AC12, E16)', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 0 });
    const res = await book(ctx, customer, event.id, 1);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe('This event is sold out');
  });

  it('allows booking exactly the seats left, reaching zero', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 2 });
    expect((await book(ctx, customer, event.id, 2)).status).toBe(201);
    expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(0);
  });

  it('refuses booking once the event has started, seats unchanged (AC13, E17)', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
    ctx.clock.set(event.startsAt);
    customer = await relogin(ctx, customer);

    const res = await book(ctx, customer, event.id, 1);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe('This event has already started, so it can no longer be booked');
    expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(50);
  });

  it('returns 404 for an unknown event', async () => {
    const res = await book(ctx, customer, 999, 1);
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Event 999 does not exist');
  });

  it('never oversells when several people book at once (S2, E27)', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 5 });
    const buyers = await Promise.all([registerUser(ctx.app), registerUser(ctx.app), registerUser(ctx.app)]);

    const results = await Promise.all(buyers.map((buyer) => book(ctx, buyer, event.id, 2)));

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 201, 409]);
    expect(results.find((r) => r.status === 409)!.body.error).toBe('Only 1 seat left for this event');
    expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(1);
  });

  it('rolls back the seat change when storing the booking fails (L16)', async () => {
    const event = await createEvent(ctx, admin, { seatsAvailable: 10 });
    ctx.db.exec(`
      CREATE TRIGGER fail_booking BEFORE INSERT ON bookings
      BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;
    `);

    const res = await book(ctx, customer, event.id, 2);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Something went wrong on our side', requestId: res.headers['x-request-id'] });
    expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(10);
  });
});
