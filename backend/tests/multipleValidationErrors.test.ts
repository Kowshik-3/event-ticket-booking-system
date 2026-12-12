import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bearer, createAdmin, createEvent, createTestContext, eventPayload, registerUser, type Session, type TestContext } from './helpers';

/**
 * TB-25: every problem with a request comes back at once, as { error, details: [{ field,
 * message }] }, so a form can mark all fields together. Single problems keep their usual
 * status and message (API compatibility).
 */
describe('multiple validation errors (TB-25)', () => {
  let ctx: TestContext;
  let admin: Session;
  beforeEach(async () => {
    ctx = createTestContext();
    admin = await createAdmin(ctx);
  });
  afterEach(() => ctx.close());

  const fields = (res: { body: { details?: { field: string }[] } }) => [...new Set((res.body.details ?? []).map((d) => d.field))].sort();
  const createWith = (overrides: Record<string, unknown>) =>
    request(ctx.app).post('/api/events').set('Authorization', bearer(admin)).send(eventPayload(ctx.clock, overrides));

  it('creating an event with many invalid fields lists all of them in one 400', async () => {
    const res = await createWith({ code: '!', name: '', venue: '', category: 'opera', price: -1, seatsAvailable: 1.5 });
    expect(res.status).toBe(400);
    expect(fields(res)).toEqual(['category', 'code', 'name', 'price', 'seatsAvailable', 'venue']);
    expect(res.body.error).toMatch(/^Invalid request - /);
  });

  it('a past date and a taken code together: one 400 with both fields', async () => {
    const existing = await createEvent(ctx, admin);
    const res = await createWith({ code: existing.code, startsAt: ctx.clock.inDays(-1) });
    expect(res.status).toBe(400);
    expect(res.body.details).toEqual([
      { field: 'startsAt', message: 'Event date must be in the future' },
      { field: 'code', message: 'is already in use' },
    ]);
  });

  it('one problem alone keeps its usual answer: 409 for a taken code, 400 for a past date', async () => {
    const existing = await createEvent(ctx, admin);
    const taken = await createWith({ code: existing.code });
    expect(taken.status).toBe(409);
    expect(taken.body).toEqual({ error: `Event code ${existing.code} is already in use`, details: [{ field: 'code', message: 'is already in use' }] });

    const past = await createWith({ startsAt: ctx.clock.inDays(-1) });
    expect(past.status).toBe(400);
    expect(past.body.details).toEqual([{ field: 'startsAt', message: 'Event date must be in the future' }]);
  });

  it('editing an event reports a taken code and a past date together', async () => {
    const first = await createEvent(ctx, admin);
    const second = await createEvent(ctx, admin);
    const res = await request(ctx.app)
      .put(`/api/events/${second.id}`)
      .set('Authorization', bearer(admin))
      .send({ code: first.code, startsAt: ctx.clock.inDays(-2) });
    expect(res.status).toBe(400);
    expect(fields(res)).toEqual(['code', 'startsAt']);
  });

  it('registration lists every invalid field, and a taken email is a field error too (409, same message)', async () => {
    const bad = await request(ctx.app).post('/api/auth/register').send({ name: '', email: 'nope', password: 'short' });
    expect(bad.status).toBe(400);
    expect(fields(bad)).toEqual(['email', 'name', 'password']);

    const someone = await registerUser(ctx.app);
    const taken = await request(ctx.app)
      .post('/api/auth/register')
      .send({ name: 'Copy', email: someone.user.email, password: 'long-enough-pw' });
    expect(taken.status).toBe(409);
    expect(taken.body).toEqual({ error: 'That email is already registered', details: [{ field: 'email', message: 'is already registered' }] });
  });

  it('search filters: every invalid parameter at once', async () => {
    const res = await request(ctx.app)
      .get('/api/events/search?minPrice=-5&from=yesterday&category=opera')
      .set('Authorization', bearer(admin));
    expect(res.status).toBe(400);
    expect(fields(res)).toEqual(['category', 'from', 'minPrice']);
  });

  it('validation errors are kept apart from unexpected server errors (no details, no internals)', async () => {
    ctx.db.exec('DROP TABLE bookings');
    const res = await request(ctx.app).get('/api/bookings/me').set('Authorization', bearer(admin));
    expect(res.status).toBe(500);
    expect(res.body.details).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/bookings|sqlite|no such table/i);
  });
});
