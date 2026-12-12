import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bearer, book, createAdmin, createEvent, createTestContext, registerUser, type Session, type TestContext } from './helpers';

/** TB-15: the admin list shows booked seats for the events on screen, in one request. */
describe('GET /api/events/booking-summaries (TB-15)', () => {
  let ctx: TestContext;
  let admin: Session;
  beforeEach(async () => {
    ctx = createTestContext();
    admin = await createAdmin(ctx);
  });
  afterEach(() => ctx.close());

  const summaries = (session: Session, query: string) =>
    request(ctx.app).get(`/api/events/booking-summaries${query}`).set('Authorization', bearer(session));

  it('counts confirmed seats and bookings per event; events without bookings get zeros', async () => {
    const busy = await createEvent(ctx, admin);
    const quiet = await createEvent(ctx, admin);
    const customer = await registerUser(ctx.app);
    await book(ctx, customer, busy.id, 3);
    const second = await book(ctx, customer, busy.id, 2);
    await request(ctx.app).post(`/api/bookings/${second.body.id}/cancel`).set('Authorization', bearer(customer));

    const res = await summaries(admin, `?ids=${busy.id},${quiet.id},${busy.id},9999`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      [busy.id]: { total: 2, confirmed: 1, cancelled: 1, confirmedTickets: 3 },
      [quiet.id]: { total: 0, confirmed: 0, cancelled: 0, confirmedTickets: 0 },
      9999: { total: 0, confirmed: 0, cancelled: 0, confirmedTickets: 0 },
    });
  });

  it('is for admins only', async () => {
    const customer = await registerUser(ctx.app);
    expect((await summaries(customer, '?ids=1')).status).toBe(403);
    expect((await request(ctx.app).get('/api/events/booking-summaries?ids=1')).status).toBe(401);
  });

  it.each(['', '?ids=', '?ids=a,b', '?ids=1,,2', '?ids=0', `?ids=${Array.from({ length: 101 }, (_, i) => i + 1).join(',')}`])(
    'rejects bad ids %s with a 400 naming the field',
    async (query) => {
      const res = await summaries(admin, query);
      expect(res.status).toBe(400);
      expect(res.body.details[0].field).toBe('ids');
    },
  );
});
