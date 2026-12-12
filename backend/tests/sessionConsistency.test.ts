import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAdmin, createTestContext, registerUser, type Session, type TestContext } from './helpers';

/**
 * TB-14: what the browser's session re-checks rely on. With the cookie session (as the web
 * app uses it), /api/auth/me and every request reflect the database's current role, and an
 * ended session answers 401 everywhere.
 */
describe('session consistency for browser sessions (TB-14)', () => {
  let ctx: TestContext;
  beforeEach(() => {
    ctx = createTestContext();
  });
  afterEach(() => ctx.close());

  const cookie = (s: Session) => `tb_session=${s.token}; tb_csrf=${s.csrfToken}`;
  const me = (s: Session) => request(ctx.app).get('/api/auth/me').set('Cookie', cookie(s));
  const addSeats = (s: Session) =>
    request(ctx.app).post('/api/events/1/add-seats').set('Cookie', cookie(s)).set('X-CSRF-Token', s.csrfToken).send({ seats: 5 });

  it('a demoted admin: /me reports the new role at once, and admin actions are refused (403)', async () => {
    const admin = await createAdmin(ctx);
    expect((await me(admin)).body.user.role).toBe('admin');

    ctx.db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(admin.user.id);
    expect((await me(admin)).body.user.role).toBe('user');
    expect((await addSeats(admin)).status).toBe(403);
  });

  it('a promoted customer gets admin rights without logging in again', async () => {
    const customer = await registerUser(ctx.app);
    ctx.db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(customer.user.id);
    expect((await me(customer)).body.user.role).toBe('admin');
  });

  it('a deleted account: the session stops working (401)', async () => {
    const customer = await registerUser(ctx.app);
    ctx.db.prepare('DELETE FROM users WHERE id = ?').run(customer.user.id);
    expect((await me(customer)).status).toBe(401);
  });

  it('logging out in one tab ends the session for every tab sharing the cookie (revoked, 401)', async () => {
    const customer = await registerUser(ctx.app);
    const logout = await request(ctx.app).post('/api/auth/logout').set('Cookie', cookie(customer)).set('X-CSRF-Token', customer.csrfToken);
    expect(logout.status).toBe(204);
    const other = await me(customer); // the other tab still sends the old cookie
    expect(other.status).toBe(401);
    expect(JSON.stringify(other.body)).not.toContain(customer.token);
  });

  it('an expired session answers 401 on /me', async () => {
    const customer = await registerUser(ctx.app);
    ctx.clock.advance(9 * 60 * 60 * 1000); // past the 8-hour lifetime
    expect((await me(customer)).status).toBe(401);
  });
});
