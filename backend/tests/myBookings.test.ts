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

describe('my bookings and cancellation', () => {
  let ctx: TestContext;
  let admin: Session;
  let customer: Session;

  beforeEach(async () => {
    ctx = createTestContext();
    admin = await createAdmin(ctx);
    customer = await registerUser(ctx.app);
  });
  afterEach(() => ctx.close());

  const myBookings = (session: Session) =>
    request(ctx.app).get('/api/bookings/me').set('Authorization', bearer(session));
  const cancel = (session: Session, bookingId: number | string) =>
    request(ctx.app).post(`/api/bookings/${bookingId}/cancel`).set('Authorization', bearer(session));

  describe('GET /api/bookings/me', () => {
    it('returns only the caller’s bookings, newest first, with an event summary (AC15)', async () => {
      const someoneElse = await registerUser(ctx.app);
      const first = await createEvent(ctx, admin, { name: 'First' });
      const second = await createEvent(ctx, admin, { name: 'Second' });

      const older = await book(ctx, customer, first.id, 1);
      ctx.clock.advance(60_000);
      await book(ctx, someoneElse, first.id, 1);
      ctx.clock.advance(60_000);
      const newer = await book(ctx, customer, second.id, 2);

      const res = await myBookings(customer);

      expect(res.status).toBe(200);
      expect(res.body.map((b: { id: number }) => b.id)).toEqual([newer.body.id, older.body.id]);
      expect(res.body[0].event).toEqual({
        id: second.id,
        code: second.code,
        name: 'Second',
        venue: 'Stadium Arena, Mumbai',
        category: 'concert',
        startsAt: second.startsAt,
      });
    });

    it('keeps the price paid after the admin changes the event price (AC15)', async () => {
      const event = await createEvent(ctx, admin, { price: 500 });
      await book(ctx, customer, event.id, 2);

      await request(ctx.app).put(`/api/events/${event.id}`).set('Authorization', bearer(admin)).send({ price: 900 });

      const [booking] = (await myBookings(customer)).body;
      expect(booking.unitPrice).toBe(500);
      expect(booking.totalPrice).toBe(1000);
      expect((await getEvent(ctx, customer, event.id)).price).toBe(900);
    });

    it('returns [] for a user with no bookings', async () => {
      expect((await myBookings(customer)).body).toEqual([]);
    });
  });

  describe('POST /api/bookings/:id/cancel', () => {
    it('cancels, sets cancelledAt and returns the seats (AC16)', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
      const booking = await book(ctx, customer, event.id, 3);
      expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(47);
      ctx.clock.advance(60_000);

      const res = await cancel(customer, booking.body.id);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('cancelled');
      expect(res.body.cancelledAt).toBe(ctx.clock.now().toISOString());
      expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(50);
    });

    it('refuses a second cancel and returns seats only once (AC16, E19)', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
      const booking = await book(ctx, customer, event.id, 3);
      await cancel(customer, booking.body.id);

      const again = await cancel(customer, booking.body.id);

      expect(again.status).toBe(409);
      expect(again.body.error).toBe('This booking is already cancelled');
      expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(50);
    });

    it('refuses concurrent double cancels beyond the first', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
      const booking = await book(ctx, customer, event.id, 3);

      const results = await Promise.all([cancel(customer, booking.body.id), cancel(customer, booking.body.id)]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect((await getEvent(ctx, customer, event.id)).seatsAvailable).toBe(50);
    });

    it('forbids another customer from cancelling (AC17, E18)', async () => {
      const event = await createEvent(ctx, admin);
      const booking = await book(ctx, customer, event.id, 1);
      const stranger = await registerUser(ctx.app);

      const res = await cancel(stranger, booking.body.id);

      expect(res.status).toBe(403);
      expect(res.body.error).toBe('You can only cancel your own bookings');
    });

    it('forbids an admin from cancelling someone else’s booking (AC17)', async () => {
      const event = await createEvent(ctx, admin);
      const booking = await book(ctx, customer, event.id, 1);
      const res = await cancel(admin, booking.body.id);
      expect(res.status).toBe(403);
    });

    it('refuses to cancel once the event has started, seats unchanged (AC17, E20)', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 10 });
      const booking = await book(ctx, customer, event.id, 2);
      ctx.clock.set(event.startsAt);
      customer = await relogin(ctx, customer);

      const res = await cancel(customer, booking.body.id);

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('This event has already started, so the booking can no longer be cancelled');
      const [stored] = (await myBookings(customer)).body;
      expect(stored.status).toBe('confirmed');
    });

    it('returns 404 for an unknown booking (E9)', async () => {
      const res = await cancel(customer, 999);
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Booking 999 does not exist');
    });

    it('returns 400 for a non-numeric id (E3)', async () => {
      const res = await cancel(customer, 'abc');
      expect(res.status).toBe(400);
    });

    it('shows the cancelled booking in my bookings (S4)', async () => {
      const event = await createEvent(ctx, admin);
      const booking = await book(ctx, customer, event.id, 2);
      await cancel(customer, booking.body.id);

      const [stored] = (await myBookings(customer)).body;
      expect(stored.status).toBe('cancelled');
      expect(stored.cancelledAt).not.toBeNull();
    });
  });
});
