import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  bearer,
  book,
  createAdmin,
  createEvent,
  createTestContext,
  eventPayload,
  getEvent,
  registerUser,
  relogin,
  type Session,
  type TestContext,
} from './helpers';

describe('events', () => {
  let ctx: TestContext;
  let admin: Session;
  let customer: Session;

  beforeEach(async () => {
    ctx = createTestContext();
    admin = await createAdmin(ctx);
    customer = await registerUser(ctx.app);
  });
  afterEach(() => ctx.close());

  describe('POST /api/events (create)', () => {
    it('creates an event and returns it with price in rupees', async () => {
      const body = eventPayload(ctx.clock, { code: 'ROCK-2030', price: 1499.5 });
      const res = await request(ctx.app).post('/api/events').set('Authorization', bearer(admin)).send(body);

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(Number),
        code: 'ROCK-2030',
        name: body.name,
        venue: body.venue,
        category: 'concert',
        description: body.description,
        startsAt: body.startsAt,
        price: 1499.5,
        seatsAvailable: 120,
        createdAt: ctx.clock.now().toISOString(),
        updatedAt: ctx.clock.now().toISOString(),
      });
    });

    it('stores the price as integer paise', async () => {
      const event = await createEvent(ctx, admin, { price: 1499.5 });
      const row = ctx.db.prepare('SELECT price_cents FROM events WHERE id = ?').get(event.id) as { price_cents: number };
      expect(row.price_cents).toBe(149950);
    });

    it('trims and upper-cases the code (AC6)', async () => {
      const event = await createEvent(ctx, admin, { code: '  rock-2030 ' });
      expect(event.code).toBe('ROCK-2030');
    });

    it('rejects a duplicate code, ignoring case, with 409 (AC6)', async () => {
      await createEvent(ctx, admin, { code: '  rock-2030 ' });
      const res = await request(ctx.app)
        .post('/api/events')
        .set('Authorization', bearer(admin))
        .send(eventPayload(ctx.clock, { code: 'rock-2030' }));

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Event code ROCK-2030 is already in use');
    });

    it('defaults description to an empty string', async () => {
      const { description: _omit, ...body } = eventPayload(ctx.clock);
      const res = await request(ctx.app).post('/api/events').set('Authorization', bearer(admin)).send(body);
      expect(res.status).toBe(201);
      expect(res.body.description).toBe('');
    });

    it('normalises startsAt with an offset to UTC', async () => {
      const event = await createEvent(ctx, admin, { startsAt: '2030-02-01T19:30:00+05:30' });
      expect(event.startsAt).toBe('2030-02-01T14:00:00.000Z');
    });

    it('rejects a date in the past with 400 on startsAt (AC7)', async () => {
      const res = await request(ctx.app)
        .post('/api/events')
        .set('Authorization', bearer(admin))
        .send(eventPayload(ctx.clock, { startsAt: ctx.clock.inDays(-1) }));

      expect(res.status).toBe(400);
      expect(res.body.details).toEqual([{ field: 'startsAt', message: 'Event date must be in the future' }]);
    });

    it.each([
      ['price', { price: 10.123 }],
      ['price', { price: -1 }],
      ['price', { price: 1_000_001 }],
      ['price', { price: '500' }],
      ['seatsAvailable', { seatsAvailable: 2.5 }],
      ['seatsAvailable', { seatsAvailable: -1 }],
      ['category', { category: 'circus' }],
      ['code', { code: 'a' }],
      ['code', { code: 'has space' }],
      ['code', { code: 'x'.repeat(25) }],
      ['name', { name: '' }],
      ['venue', { venue: 'v'.repeat(121) }],
      ['description', { description: 'd'.repeat(2001) }],
      ['startsAt', { startsAt: 'next friday' }],
    ])('rejects an invalid %s with 400 naming that field (AC7)', async (field, override) => {
      const res = await request(ctx.app)
        .post('/api/events')
        .set('Authorization', bearer(admin))
        .send(eventPayload(ctx.clock, override));

      expect(res.status).toBe(400);
      expect(res.body.details.map((d: { field: string }) => d.field)).toContain(field);
    });

    it('rejects missing required fields', async () => {
      const res = await request(ctx.app).post('/api/events').set('Authorization', bearer(admin)).send({});
      expect(res.status).toBe(400);
      const fields = res.body.details.map((d: { field: string }) => d.field);
      expect(fields).toEqual(expect.arrayContaining(['code', 'name', 'venue', 'category', 'startsAt', 'price', 'seatsAvailable']));
    });
  });

  describe('GET /api/events (upcoming)', () => {
    it('omits events that have started and sorts soonest first (AC8)', async () => {
      const later = await createEvent(ctx, admin, { startsAt: ctx.clock.inDays(20) });
      const soon = await createEvent(ctx, admin, { startsAt: ctx.clock.inDays(2) });
      const startsTomorrow = await createEvent(ctx, admin, { startsAt: ctx.clock.inDays(1) });

      ctx.clock.advance(1.5 * 24 * 60 * 60 * 1000);
      customer = await relogin(ctx, customer);
      const res = await request(ctx.app).get('/api/events').set('Authorization', bearer(customer));

      expect(res.status).toBe(200);
      expect(res.body.map((e: { id: number }) => e.id)).toEqual([soon.id, later.id]);
      expect(res.body.map((e: { id: number }) => e.id)).not.toContain(startsTomorrow.id);
    });

    it('orders events at the same time by id', async () => {
      const startsAt = ctx.clock.inDays(5);
      const first = await createEvent(ctx, admin, { startsAt });
      const second = await createEvent(ctx, admin, { startsAt });
      const res = await request(ctx.app).get('/api/events').set('Authorization', bearer(customer));
      expect(res.body.map((e: { id: number }) => e.id)).toEqual([first.id, second.id]);
    });
  });

  describe('GET /api/events/:id', () => {
    it('returns one event', async () => {
      const event = await createEvent(ctx, admin);
      const res = await request(ctx.app).get(`/api/events/${event.id}`).set('Authorization', bearer(customer));
      expect(res.status).toBe(200);
      expect(res.body.id).toBe(event.id);
    });

    it('returns 404 for an unknown event', async () => {
      const res = await request(ctx.app).get('/api/events/999').set('Authorization', bearer(customer));
      expect(res.status).toBe(404);
      expect(res.body.error).toBe('Event 999 does not exist');
    });

    it.each(['abc', '0', '-1', '1.5'])('returns 400 for id "%s"', async (id) => {
      const res = await request(ctx.app).get(`/api/events/${id}`).set('Authorization', bearer(customer));
      expect(res.status).toBe(400);
      expect(res.body.error).toBe('id must be a positive whole number');
    });
  });

  describe('PUT /api/events/:id (update)', () => {
    it('changes only the fields sent (AC9)', async () => {
      const event = await createEvent(ctx, admin, { name: 'Old name', price: 500 });
      ctx.clock.advance(60_000);

      const res = await request(ctx.app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', bearer(admin))
        .send({ name: 'New name', price: 650.25 });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        name: 'New name',
        price: 650.25,
        code: event.code,
        seatsAvailable: event.seatsAvailable,
        startsAt: event.startsAt,
        updatedAt: ctx.clock.now().toISOString(),
      });
    });

    it('rejects seatsAvailable with 400 (AC9, E12)', async () => {
      const event = await createEvent(ctx, admin);
      const res = await request(ctx.app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', bearer(admin))
        .send({ seatsAvailable: 5000 });

      expect(res.status).toBe(400);
      expect(res.body.error).toContain(
        'cannot change seatsAvailable here (seat counts change through add-seats and bookings)',
      );
      expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(120);
    });

    it('rejects unknown fields with 400', async () => {
      const event = await createEvent(ctx, admin);
      const res = await request(ctx.app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', bearer(admin))
        .send({ name: 'Fine', colour: 'red' });
      expect(res.status).toBe(400);
      expect(res.body.details).toEqual([{ field: 'colour', message: 'is not a field you can change' }]);
    });

    it('rejects an empty body with 400 (E13)', async () => {
      const event = await createEvent(ctx, admin);
      const res = await request(ctx.app).put(`/api/events/${event.id}`).set('Authorization', bearer(admin)).send({});
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('send at least one field to change');
    });

    it('rejects a code used by another event with 409 (E10)', async () => {
      await createEvent(ctx, admin, { code: 'TAKEN' });
      const event = await createEvent(ctx, admin, { code: 'MINE' });
      const res = await request(ctx.app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', bearer(admin))
        .send({ code: 'taken' });
      expect(res.status).toBe(409);
      expect(res.body.error).toBe('Event code TAKEN is already in use');
    });

    it('lets an event keep its own code in any case', async () => {
      const event = await createEvent(ctx, admin, { code: 'MINE' });
      const res = await request(ctx.app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', bearer(admin))
        .send({ code: ' mine ', name: 'Renamed' });
      expect(res.status).toBe(200);
      expect(res.body.code).toBe('MINE');
    });

    it('rejects moving the date into the past (E11)', async () => {
      const event = await createEvent(ctx, admin);
      const res = await request(ctx.app)
        .put(`/api/events/${event.id}`)
        .set('Authorization', bearer(admin))
        .send({ startsAt: ctx.clock.inDays(-2) });
      expect(res.status).toBe(400);
      expect(res.body.details).toEqual([{ field: 'startsAt', message: 'Event date must be in the future' }]);
    });

    it('returns 404 for an unknown event', async () => {
      const res = await request(ctx.app)
        .put('/api/events/999')
        .set('Authorization', bearer(admin))
        .send({ name: 'Nope' });
      expect(res.status).toBe(404);
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('deletes the event and its bookings, returning 204 (F9, L22)', async () => {
      const event = await createEvent(ctx, admin);
      expect((await book(ctx, customer, event.id, 2)).status).toBe(201);

      const res = await request(ctx.app).delete(`/api/events/${event.id}`).set('Authorization', bearer(admin));

      expect(res.status).toBe(204);
      expect((await request(ctx.app).get(`/api/events/${event.id}`).set('Authorization', bearer(admin))).status).toBe(404);
      const mine = await request(ctx.app).get('/api/bookings/me').set('Authorization', bearer(customer));
      expect(mine.body).toEqual([]);
    });

    it('returns 404 for an unknown event', async () => {
      const res = await request(ctx.app).delete('/api/events/999').set('Authorization', bearer(admin));
      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/events/:id/add-seats', () => {
    it('adds seats (AC14)', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 120 });
      const res = await request(ctx.app)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', bearer(admin))
        .send({ seats: 50 });
      expect(res.status).toBe(200);
      expect(res.body.seatsAvailable).toBe(170);
    });

    it.each([0, -5, 2.5, '50', null])('rejects seats=%j with 400 and leaves seats unchanged (AC14)', async (seats) => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 120 });
      const res = await request(ctx.app)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', bearer(admin))
        .send({ seats });
      expect(res.status).toBe(400);
      expect(res.body.error).toContain('seats');
      expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(120);
    });

    it('reopens a sold-out event for booking (L21)', async () => {
      const event = await createEvent(ctx, admin, { seatsAvailable: 0 });
      expect((await book(ctx, customer, event.id, 1)).status).toBe(409);

      await request(ctx.app)
        .post(`/api/events/${event.id}/add-seats`)
        .set('Authorization', bearer(admin))
        .send({ seats: 10 });

      expect((await book(ctx, customer, event.id, 1)).status).toBe(201);
    });

    it('returns 404 for an unknown event', async () => {
      const res = await request(ctx.app)
        .post('/api/events/999/add-seats')
        .set('Authorization', bearer(admin))
        .send({ seats: 5 });
      expect(res.status).toBe(404);
    });
  });
});
