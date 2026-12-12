import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { configWarnings, DEV_CLIENT_ORIGIN, loadConfig, MIN_PRODUCTION_SECRET_LENGTH, parseClientOrigin } from '../src/config';
import {
  bearer,
  createAdmin,
  createEvent,
  createTestContext,
  registerUser,
  responseCookies,
  sessionFrom,
  TEST_SECRET,
  type TestContext,
} from './helpers';

/** Anything shaped like a JWT (three base64url parts, the first starting with "eyJ"). */
const JWT_PATTERN = /eyJ[\w-]+\.[\w-]+\.[\w-]+/;
const PASSWORD = 'correct-horse';

describe('TB-17 review: token exposure, API-client tokens, CORS and login CSRF', () => {
  let ctx: TestContext;
  beforeEach(() => {
    ctx = createTestContext();
  });
  afterEach(() => ctx.close());

  describe('browser login never exposes the JWT to page scripts', () => {
    it('login responds with the user and CSRF token only; the JWT is only in the HttpOnly cookie', async () => {
      await registerUser(ctx.app, { email: 'asha@example.com' });
      const res = await request(ctx.app).post('/api/auth/login').send({ email: 'asha@example.com', password: PASSWORD });

      expect(res.status).toBe(200);
      expect(Object.keys(res.body).sort()).toEqual(['csrfToken', 'user']);
      expect(JSON.stringify(res.body)).not.toMatch(JWT_PATTERN);
      expect(sessionFrom(res).token).toMatch(JWT_PATTERN);
    });

    it('registration does the same', async () => {
      const res = await request(ctx.app)
        .post('/api/auth/register')
        .send({ name: 'New', email: 'new@example.com', password: PASSWORD });

      expect(res.status).toBe(201);
      expect(Object.keys(res.body).sort()).toEqual(['csrfToken', 'user']);
      expect(JSON.stringify(res.body)).not.toMatch(JWT_PATTERN);
    });

    it('no other browser-facing auth response contains it either (/me, logout)', async () => {
      const session = await registerUser(ctx.app, { email: 'asha@example.com' });
      const me = await request(ctx.app).get('/api/auth/me').set('Cookie', `tb_session=${session.token}`);
      expect(JSON.stringify(me.body)).not.toMatch(JWT_PATTERN);
      const out = await request(ctx.app)
        .post('/api/auth/logout')
        .set('Cookie', `tb_session=${session.token}`)
        .set('X-CSRF-Token', session.csrfToken);
      expect(out.text).toBe('');
    });
  });

  describe('POST /api/auth/token (API clients)', () => {
    it('returns a Bearer token in the body and sets no cookies', async () => {
      const { user } = await registerUser(ctx.app, { email: 'client@example.com' });
      const res = await request(ctx.app).post('/api/auth/token').send({ email: 'CLIENT@example.com', password: PASSWORD });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ token: expect.stringMatching(JWT_PATTERN), tokenType: 'Bearer', expiresAt: '2030-01-01T17:00:00.000Z', user });
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.headers['cache-control']).toBe('no-store');
      const payload = jwt.verify(res.body.token, TEST_SECRET, { ignoreExpiration: true }) as jwt.JwtPayload;
      expect(payload.sub).toBe(String(user.id));
    });

    it('the token works with the Authorization header, with no CSRF token needed', async () => {
      const admin = await createAdmin(ctx);
      const event = await createEvent(ctx, admin);
      await registerUser(ctx.app, { email: 'client@example.com' });
      const { body } = await request(ctx.app).post('/api/auth/token').send({ email: 'client@example.com', password: PASSWORD });

      const booked = await request(ctx.app).post(`/api/events/${event.id}/book`).set('Authorization', bearer(body.token)).send({ tickets: 1 });
      expect(booked.status).toBe(201);
    });

    it('can be revoked with logout', async () => {
      await registerUser(ctx.app, { email: 'client@example.com' });
      const { body } = await request(ctx.app).post('/api/auth/token').send({ email: 'client@example.com', password: PASSWORD });
      expect((await request(ctx.app).post('/api/auth/logout').set('Authorization', bearer(body.token))).status).toBe(204);
      expect((await request(ctx.app).get('/api/events').set('Authorization', bearer(body.token))).status).toBe(401);
    });

    it('gives the same 401 as login for a wrong password or unknown email, and 400 for a bad body', async () => {
      await registerUser(ctx.app, { email: 'client@example.com' });
      const wrong = await request(ctx.app).post('/api/auth/token').send({ email: 'client@example.com', password: 'nope-nope' });
      const unknown = await request(ctx.app).post('/api/auth/token').send({ email: 'ghost@example.com', password: 'nope-nope' });
      expect([wrong.status, unknown.status]).toEqual([401, 401]);
      expect(wrong.body).toEqual(unknown.body);
      expect((await request(ctx.app).post('/api/auth/token').send({ email: 'client@example.com' })).status).toBe(400);
    });

    it('shares the login limits, so using both endpoints doesn\'t double the guesses', async () => {
      await registerUser(ctx.app, { email: 'client@example.com' });
      const attempt = (path: string, password = 'wrong-password') =>
        request(ctx.app).post(path).send({ email: 'client@example.com', password });

      for (const path of ['/api/auth/token', '/api/auth/login', '/api/auth/token', '/api/auth/login', '/api/auth/token']) {
        expect((await attempt(path)).status).toBe(401);
      }
      expect((await attempt('/api/auth/login', PASSWORD)).status).toBe(429);
      expect((await attempt('/api/auth/token', PASSWORD)).status).toBe(429);
    });
  });

  describe('login CSRF: other sites can\'t sign a visitor in to an account they chose', () => {
    // A cross-site HTML form can only send these content types without a CORS preflight.
    it.each([
      ['text/plain', JSON.stringify({ email: 'asha@example.com', password: PASSWORD })],
      ['application/x-www-form-urlencoded', `email=asha%40example.com&password=${PASSWORD}`],
      ['multipart/form-data; boundary=x', `--x\r\nContent-Disposition: form-data; name="email"\r\n\r\nasha@example.com\r\n--x--`],
    ])('refuses %s bodies with 400 and sets no cookie', async (type, body) => {
      await registerUser(ctx.app, { email: 'asha@example.com' });
      for (const path of ['/api/auth/login', '/api/auth/register']) {
        const res = await request(ctx.app).post(path).set('Origin', 'https://evil.example').set('Content-Type', type).send(body);
        expect(res.status).toBe(400);
        expect(res.headers['set-cookie']).toBeUndefined();
      }
    });
  });

  describe('CORS never lets another origin use the session cookies', () => {
    const preflight = (origin: string, path = '/api/events/1/book') =>
      request(ctx.app)
        .options(path)
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST')
        .set('Access-Control-Request-Headers', 'content-type,x-csrf-token');

    it('an unlisted origin gets no permission (the allowed origin never echoes it)', async () => {
      const res = await preflight('https://evil.example');
      expect(res.headers['access-control-allow-origin']).not.toBe('https://evil.example');
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('even the configured origin is never allowed credentials, so cookies only work same-origin', async () => {
      const res = await preflight(DEV_CLIENT_ORIGIN);
      expect(res.headers['access-control-allow-origin']).toBe(DEV_CLIENT_ORIGIN);
      expect(res.headers['access-control-allow-credentials']).toBeUndefined();
      const get = await request(ctx.app).get('/api/health').set('Origin', DEV_CLIENT_ORIGIN);
      expect(get.headers['access-control-allow-credentials']).toBeUndefined();
    });

    it('a cross-site request that carries the cookie anyway (simple POST) is refused without the CSRF token', async () => {
      const admin = await createAdmin(ctx);
      const event = await createEvent(ctx, admin);
      const session = await registerUser(ctx.app);
      const booked = await request(ctx.app).post(`/api/events/${event.id}/book`).set('Authorization', bearer(session)).send({ tickets: 1 });

      const forged = await request(ctx.app)
        .post(`/api/bookings/${booked.body.id}/cancel`)
        .set('Origin', 'https://evil.example')
        .set('Cookie', `tb_session=${session.token}`);
      expect(forged.status).toBe(403);
    });

    it('clientOrigin: false turns CORS off entirely (the production default)', async () => {
      const app = createApp({ db: ctx.db, clock: ctx.clock, jwtSecret: TEST_SECRET, bcryptRounds: 4, clientOrigin: false });
      const res = await request(app).get('/api/health').set('Origin', DEV_CLIENT_ORIGIN);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
      // Same-origin requests don't need CORS, so the app still works:
      const login = await request(app).post('/api/auth/register').set('Origin', 'http://localhost:4000').send({ name: 'A', email: 'a@example.com', password: PASSWORD });
      expect(login.status).toBe(201);
      expect(responseCookies(login).tb_session).toMatch(JWT_PATTERN);
    });
  });

  describe('CLIENT_ORIGIN configuration', () => {
    const STRONG = 'x'.repeat(MIN_PRODUCTION_SECRET_LENGTH);

    it('defaults to the Vite dev origin in development and to none in production', () => {
      expect(loadConfig({}).clientOrigin).toBe(DEV_CLIENT_ORIGIN);
      expect(loadConfig({ NODE_ENV: 'production', JWT_SECRET: STRONG }).clientOrigin).toBe(false);
      expect(loadConfig({ JWT_SECRET: STRONG }, { productionBuild: true }).clientOrigin).toBe(false);
    });

    it('accepts an exact origin, or false/none', () => {
      expect(parseClientOrigin(' https://app.example.com ', true)).toBe('https://app.example.com');
      expect(parseClientOrigin('http://localhost:5174', false)).toBe('http://localhost:5174');
      expect(parseClientOrigin('none', false)).toBe(false);
      expect(parseClientOrigin('FALSE', false)).toBe(false);
    });

    it('warns at startup when production still allows the dev origin (a leftover from an old .env)', () => {
      const prod = (env: Record<string, string>) => configWarnings(loadConfig({ NODE_ENV: 'production', JWT_SECRET: STRONG, ...env }));
      expect(prod({ CLIENT_ORIGIN: 'http://localhost:5173' })).toEqual([expect.stringContaining('remove CLIENT_ORIGIN')]);
      expect(prod({ CLIENT_ORIGIN: 'https://tools.example.com' })).toEqual([]);
      expect(prod({})).toEqual([]);
      expect(configWarnings(loadConfig({ CLIENT_ORIGIN: 'http://localhost:5173' }))).toEqual([]); // fine in development
      expect(prod({ COOKIE_SECURE: 'false' })).toEqual([expect.stringContaining('COOKIE_SECURE=false')]);
    });

    it.each([
      ['https://app.example.com/', 'use "https://app.example.com"'],
      ['https://app.example.com/app', 'use "https://app.example.com"'],
      ['*', 'must be an origin'],
      ['app.example.com', 'must be an origin'],
      ['ftp://app.example.com', 'must be an origin'],
    ])('refuses %s (it would never match, or would let any site in)', (value, message) => {
      expect(() => loadConfig({ CLIENT_ORIGIN: value })).toThrow(message);
    });
  });
});
