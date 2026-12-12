import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bearer, createAdmin, createTestContext, registerUser, sessionFrom, TEST_SECRET, type TestContext } from './helpers';

describe('auth', () => {
  let ctx: TestContext;
  beforeEach(() => {
    ctx = createTestContext();
  });
  afterEach(() => ctx.close());

  describe('POST /api/auth/register', () => {
    it('creates a customer, signs them in with the session cookie and returns the public profile', async () => {
      const res = await request(ctx.app)
        .post('/api/auth/register')
        .send({ name: '  Asha Rao ', email: 'Asha@Example.com', password: 'correct-horse' });

      expect(res.status).toBe(201);
      expect(sessionFrom(res).token).toEqual(expect.any(String));
      expect(res.body.token).toBeUndefined(); // only in the HttpOnly cookie
      expect(res.body.user).toEqual({ id: expect.any(Number), name: 'Asha Rao', email: 'asha@example.com', role: 'user' });
    });

    it('ignores "role": "admin" in the body (AC2)', async () => {
      const res = await request(ctx.app)
        .post('/api/auth/register')
        .send({ name: 'Sneaky', email: 'sneaky@example.com', password: 'correct-horse', role: 'admin' });

      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe('user');
    });

    it('stores only a bcrypt hash of the password (AC2)', async () => {
      await registerUser(ctx.app, { email: 'hash@example.com', password: 'plain-text-pw' });
      const row = ctx.db.prepare('SELECT password_hash FROM users WHERE email = ?').get('hash@example.com') as {
        password_hash: string;
      };
      expect(row.password_hash).not.toBe('plain-text-pw');
      expect(row.password_hash).toMatch(/^\$2[aby]\$/);
    });

    it('never returns the password hash', async () => {
      const res = await request(ctx.app)
        .post('/api/auth/register')
        .send({ name: 'A', email: 'nohash@example.com', password: 'correct-horse' });
      expect(JSON.stringify(res.body)).not.toMatch(/password/i);
    });

    it('rejects a duplicate email regardless of case with 409 (AC3)', async () => {
      await registerUser(ctx.app, { email: 'asha@example.com' });
      const res = await request(ctx.app)
        .post('/api/auth/register')
        .send({ name: 'Asha Again', email: 'ASHA@example.com', password: 'correct-horse' });

      expect(res.status).toBe(409);
      expect(res.body.error).toBe('That email is already registered');
    });

    it.each([
      [{ email: 'a@example.com', password: 'correct-horse' }, 'name'],
      [{ name: 'A', email: 'not-an-email', password: 'correct-horse' }, 'email'],
      [{ name: 'A', email: 'a@example.com', password: 'short' }, 'password'],
      [{ name: 'A', email: 'a@example.com', password: 12345678 }, 'password'],
      [{ name: 'x'.repeat(81), email: 'a@example.com', password: 'correct-horse' }, 'name'],
    ])('rejects invalid input %j with 400 naming the field', async (body, field) => {
      const res = await request(ctx.app).post('/api/auth/register').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error).toContain(`Invalid request - ${field}`);
      expect(res.body.details).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
    });

    it('explains a short password in plain words', async () => {
      const res = await request(ctx.app)
        .post('/api/auth/register')
        .send({ name: 'A', email: 'a@example.com', password: 'short' });
      expect(res.body.details[0].message).toBe('Password must be at least 8 characters');
    });
  });

  describe('POST /api/auth/login', () => {
    it('returns a token whose sub is the user id and role claim matches (AC4)', async () => {
      const { user } = await registerUser(ctx.app, { email: 'login@example.com', password: 'correct-horse' });

      const res = await request(ctx.app)
        .post('/api/auth/login')
        .send({ email: 'LOGIN@example.com', password: 'correct-horse' });

      expect(res.status).toBe(200);
      expect(res.body.user).toEqual(user);
      const payload = jwt.verify(sessionFrom(res).token, TEST_SECRET, { ignoreExpiration: true }) as jwt.JwtPayload;
      expect(payload.sub).toBe(String(user.id));
      expect(payload.role).toBe('user');
      expect(payload.exp! - payload.iat!).toBe(8 * 60 * 60);
    });

    it('gives an admin a token with the admin role', async () => {
      const admin = await createAdmin(ctx);
      const payload = jwt.decode(admin.token) as jwt.JwtPayload;
      expect(payload.role).toBe('admin');
      expect(admin.user.role).toBe('admin');
    });

    it('returns the same 401 for a wrong password and an unknown email (AC4)', async () => {
      await registerUser(ctx.app, { email: 'known@example.com', password: 'correct-horse' });

      const wrongPassword = await request(ctx.app)
        .post('/api/auth/login')
        .send({ email: 'known@example.com', password: 'wrong-password' });
      const unknownEmail = await request(ctx.app)
        .post('/api/auth/login')
        .send({ email: 'nobody@example.com', password: 'correct-horse' });

      expect(wrongPassword.status).toBe(401);
      expect(unknownEmail.status).toBe(401);
      expect(wrongPassword.body).toEqual({ error: 'Invalid email or password' });
      expect(unknownEmail.body).toEqual(wrongPassword.body);
    });

    it('rejects a missing password with 400', async () => {
      const res = await request(ctx.app).post('/api/auth/login').send({ email: 'a@example.com' });
      expect(res.status).toBe(400);
    });
  });

  describe('protected endpoints', () => {
    it.each([
      ['get', '/api/events'],
      ['get', '/api/events/search'],
      ['get', '/api/events/1'],
      ['post', '/api/events'],
      ['put', '/api/events/1'],
      ['delete', '/api/events/1'],
      ['get', '/api/events/1/booking-summary'],
      ['post', '/api/events/1/book'],
      ['post', '/api/events/1/add-seats'],
      ['get', '/api/bookings/me'],
      ['post', '/api/bookings/1/cancel'],
    ] as const)('%s %s returns 401 without a token (AC5)', async (method, path) => {
      const res = await request(ctx.app)[method](path);
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Authentication required');
    });

    it('rejects a header that is not a Bearer token', async () => {
      const { token } = await registerUser(ctx.app);
      const res = await request(ctx.app).get('/api/events').set('Authorization', `Basic ${token}`);
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Authentication required');
    });

    it('rejects a forged token', async () => {
      const { user } = await registerUser(ctx.app);
      const forged = jwt.sign({ role: 'admin' }, 'some-other-secret', { subject: String(user.id) });
      const res = await request(ctx.app).get('/api/events').set('Authorization', bearer(forged));
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Your session is invalid or has expired');
    });

    it('rejects an expired token', async () => {
      const session = await registerUser(ctx.app);
      ctx.clock.advance(8 * 60 * 60 * 1000 + 1000);
      const res = await request(ctx.app).get('/api/events').set('Authorization', bearer(session));
      expect(res.status).toBe(401);
      expect(res.body.error).toBe('Your session is invalid or has expired');
    });

    it('rejects the token of a user who no longer exists (F3)', async () => {
      const session = await registerUser(ctx.app);
      ctx.db.prepare('DELETE FROM users WHERE id = ?').run(session.user.id);
      const res = await request(ctx.app).get('/api/events').set('Authorization', bearer(session));
      expect(res.status).toBe(401);
    });

    it('uses the role from the database, not the token (L4)', async () => {
      const admin = await createAdmin(ctx);
      ctx.db.prepare("UPDATE users SET role = 'user' WHERE id = ?").run(admin.user.id);
      const res = await request(ctx.app)
        .post('/api/events/1/add-seats')
        .set('Authorization', bearer(admin))
        .send({ seats: 5 });
      expect(res.status).toBe(403);
    });

    it.each([
      ['post', '/api/events'],
      ['put', '/api/events/1'],
      ['delete', '/api/events/1'],
      ['post', '/api/events/1/add-seats'],
      ['get', '/api/events/1/booking-summary'],
    ] as const)('%s %s returns 403 for a customer (AC5)', async (method, path) => {
      const customer = await registerUser(ctx.app);
      const res = await request(ctx.app)[method](path).set('Authorization', bearer(customer)).send({});
      expect(res.status).toBe(403);
      expect(res.body.error).toBe('Only admins can do that');
    });
  });
});
