import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import type { Express } from 'express';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { openDatabase, type DB } from '../src/db/connection';
import { CSRF_FAILED } from '../src/http/auth';
import { API_CSP, PAGE_CSP } from '../src/http/securityHeaders';
import { RevokedTokenRepository } from '../src/repositories/revokedTokenRepository';
import {
  bearer,
  createAdmin,
  createEvent,
  createTestContext,
  FakeClock,
  getEvent,
  registerUser,
  responseCookies,
  sessionFrom,
  TEST_SECRET,
  type TestContext,
} from './helpers';

const HOUR = 60 * 60 * 1000;

interface BrowserLogin {
  token: string;
  csrfToken: string;
  setCookie: string[];
  user: { id: number; email: string; role: string };
}

/** Logs in like the web app and returns the cookies the server set. */
async function browserLogin(app: Express, email: string, password: string): Promise<BrowserLogin> {
  const res = await request(app).post('/api/auth/login').send({ email, password });
  if (res.status !== 200) throw new Error(`login failed: ${res.status}`);
  return { ...sessionFrom(res), setCookie: ([] as string[]).concat(res.headers['set-cookie'] ?? []) };
}

const cookieHeader = (login: { token: string }) => `tb_session=${login.token}`;
const findCookie = (setCookie: string[], name: string) => setCookie.find((c) => c.startsWith(`${name}=`));

describe('browser sessions, CSRF, logout and security headers (TB-17)', () => {
  let ctx: TestContext;
  beforeEach(() => {
    ctx = createTestContext();
  });
  afterEach(() => ctx.close());

  async function customer() {
    const session = await registerUser(ctx.app, { email: 'asha@example.com' });
    return { session, login: await browserLogin(ctx.app, 'asha@example.com', 'correct-horse') };
  }

  describe('session cookie', () => {
    it('login stores the token in an HttpOnly, SameSite=Strict, host-only cookie', async () => {
      const { login } = await customer();
      const session = findCookie(login.setCookie, 'tb_session')!;

      expect(session).toBeDefined();
      expect(session).toContain(`tb_session=${login.token}`);
      expect(session).toMatch(/; HttpOnly/i);
      expect(session).toMatch(/; SameSite=Strict/i);
      expect(session).toMatch(/; Path=\/(;|$)/);
      expect(session).toMatch(/; Max-Age=28800/); // the 8-hour token lifetime
      expect(session).not.toMatch(/; Domain=/i);
      expect(session).not.toMatch(/; Secure/i); // plain-HTTP development
    });

    it('the CSRF cookie is readable by the page and matches the token\'s signed claim', async () => {
      const { login } = await customer();
      const csrf = findCookie(login.setCookie, 'tb_csrf')!;

      expect(csrf).toContain(`tb_csrf=${login.csrfToken}`);
      expect(csrf).not.toMatch(/HttpOnly/i);
      expect(csrf).toMatch(/; SameSite=Strict/i);
      expect(csrf).toMatch(/; Path=\/(;|$)/);
      expect(login.csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 random bytes
      expect((jwt.decode(login.token) as jwt.JwtPayload).csrf).toBe(login.csrfToken);
    });

    it('registration signs the browser in the same way', async () => {
      const res = await request(ctx.app)
        .post('/api/auth/register')
        .send({ name: 'New', email: 'new@example.com', password: 'correct-horse' });
      const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);

      expect(res.status).toBe(201);
      expect(findCookie(cookies, 'tb_session')).toMatch(/HttpOnly/i);
      expect(findCookie(cookies, 'tb_csrf')).toContain(res.body.csrfToken);
    });

    it('every login gets its own token id and CSRF token', async () => {
      await registerUser(ctx.app, { email: 'asha@example.com' });
      const a = await browserLogin(ctx.app, 'asha@example.com', 'correct-horse');
      const b = await browserLogin(ctx.app, 'asha@example.com', 'correct-horse');
      expect((jwt.decode(a.token) as jwt.JwtPayload).jti).not.toBe((jwt.decode(b.token) as jwt.JwtPayload).jti);
      expect(a.csrfToken).not.toBe(b.csrfToken);
    });

    it('failed logins set no cookies', async () => {
      await registerUser(ctx.app, { email: 'asha@example.com' });
      const res = await request(ctx.app).post('/api/auth/login').send({ email: 'asha@example.com', password: 'wrong-password' });
      expect(res.status).toBe(401);
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('the cookie alone authenticates reads, and /me returns the user and CSRF token', async () => {
      const { login } = await customer();

      const events = await request(ctx.app).get('/api/events').set('Cookie', cookieHeader(login));
      expect(events.status).toBe(200);

      const me = await request(ctx.app).get('/api/auth/me').set('Cookie', cookieHeader(login));
      expect(me.status).toBe(200);
      expect(me.body).toEqual({ user: { ...login.user }, csrfToken: login.csrfToken });
      expect(JSON.stringify(me.body)).not.toContain(login.token);
    });

    it('/me without a session is 401', async () => {
      expect((await request(ctx.app).get('/api/auth/me')).status).toBe(401);
      expect((await request(ctx.app).get('/api/auth/me').set('Cookie', 'tb_session=garbage')).status).toBe(401);
    });

    describe('over HTTPS (secureCookies, production)', () => {
      const secureApp = () =>
        createApp({ db: ctx.db, clock: ctx.clock, jwtSecret: TEST_SECRET, bcryptRounds: 4, secureCookies: true });

      it('uses __Host- prefixed, Secure cookies (a subdomain can\'t plant or overwrite them) and HSTS', async () => {
        const app = secureApp();
        await registerUser(app, { email: 'secure@example.com' });
        const login = await browserLogin(app, 'secure@example.com', 'correct-horse');

        const session = findCookie(login.setCookie, '__Host-tb_session')!;
        const csrf = findCookie(login.setCookie, '__Host-tb_csrf')!;
        for (const cookie of [session, csrf]) {
          // What browsers require before they accept a __Host- cookie:
          expect(cookie).toMatch(/; Secure/i);
          expect(cookie).toMatch(/; Path=\/(;|$)/);
          expect(cookie).not.toMatch(/; Domain=/i);
          expect(cookie).toMatch(/; SameSite=Strict/i);
        }
        expect(session).toMatch(/; HttpOnly/i);
        expect(findCookie(login.setCookie, 'tb_session')).toBeUndefined();
        const health = await request(app).get('/api/health');
        expect(health.headers['strict-transport-security']).toBe('max-age=15552000');
      });

      it('authenticates only with the __Host- cookie: an unprefixed one (which a subdomain could set) is ignored', async () => {
        const app = secureApp();
        await registerUser(app, { email: 'secure@example.com' });
        const login = await browserLogin(app, 'secure@example.com', 'correct-horse');

        expect((await request(app).get('/api/auth/me').set('Cookie', `__Host-tb_session=${login.token}`)).status).toBe(200);
        expect((await request(app).get('/api/auth/me').set('Cookie', `tb_session=${login.token}`)).status).toBe(401);
      });

      it('logout clears the __Host- cookies', async () => {
        const app = secureApp();
        await registerUser(app, { email: 'secure@example.com' });
        const login = await browserLogin(app, 'secure@example.com', 'correct-horse');
        const res = await request(app)
          .post('/api/auth/logout')
          .set('Cookie', `__Host-tb_session=${login.token}`)
          .set('X-CSRF-Token', login.csrfToken);
        expect(res.status).toBe(204);
        expect(responseCookies(res)).toEqual({ '__Host-tb_session': '', '__Host-tb_csrf': '' });
      });
    });
  });

  describe('CSRF protection for cookie-authenticated changes', () => {
    it('refuses a booking without the CSRF header, and books nothing', async () => {
      const admin = await createAdmin(ctx);
      const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
      const { login } = await customer();

      const res = await request(ctx.app)
        .post(`/api/events/${event.id}/book`)
        .set('Cookie', cookieHeader(login))
        .send({ tickets: 2 });

      expect(res.status).toBe(403);
      expect(res.body.error).toBe(CSRF_FAILED);
      expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(50);
    });

    it('refuses a wrong CSRF token, and another session\'s token', async () => {
      const admin = await createAdmin(ctx);
      const event = await createEvent(ctx, admin);
      const { login } = await customer();
      const other = await browserLogin(ctx.app, 'asha@example.com', 'correct-horse');

      for (const sent of ['nope', login.csrfToken.slice(1), other.csrfToken, '']) {
        const res = await request(ctx.app)
          .post(`/api/events/${event.id}/book`)
          .set('Cookie', cookieHeader(login))
          .set('X-CSRF-Token', sent)
          .send({ tickets: 1 });
        expect(res.status).toBe(403);
      }
    });

    it('refuses a planted CSRF cookie with a matching header (the token must match the signed claim)', async () => {
      const admin = await createAdmin(ctx);
      const event = await createEvent(ctx, admin);
      const { login } = await customer();

      const res = await request(ctx.app)
        .post(`/api/events/${event.id}/book`)
        .set('Cookie', `${cookieHeader(login)}; tb_csrf=attacker-chosen`)
        .set('X-CSRF-Token', 'attacker-chosen')
        .send({ tickets: 1 });
      expect(res.status).toBe(403);
    });

    it('accepts the request with the session\'s CSRF token', async () => {
      const admin = await createAdmin(ctx);
      const event = await createEvent(ctx, admin, { seatsAvailable: 50 });
      const { login } = await customer();

      const res = await request(ctx.app)
        .post(`/api/events/${event.id}/book`)
        .set('Cookie', cookieHeader(login))
        .set('X-CSRF-Token', login.csrfToken)
        .send({ tickets: 2 });

      expect(res.status).toBe(201);
      expect((await getEvent(ctx, admin, event.id)).seatsAvailable).toBe(48);
    });

    it('protects cancelling a booking', async () => {
      const admin = await createAdmin(ctx);
      const event = await createEvent(ctx, admin);
      const { login } = await customer();
      const booked = await request(ctx.app)
        .post(`/api/events/${event.id}/book`)
        .set('Cookie', cookieHeader(login))
        .set('X-CSRF-Token', login.csrfToken)
        .send({ tickets: 1 });

      const forged = await request(ctx.app).post(`/api/bookings/${booked.body.id}/cancel`).set('Cookie', cookieHeader(login));
      expect(forged.status).toBe(403);

      const real = await request(ctx.app)
        .post(`/api/bookings/${booked.body.id}/cancel`)
        .set('Cookie', cookieHeader(login))
        .set('X-CSRF-Token', login.csrfToken);
      expect(real.status).toBe(200);
      expect(real.body.status).toBe('cancelled');
    });

    it('protects admin changes: creating, editing and deleting events', async () => {
      await createAdmin(ctx);
      const login = await browserLogin(ctx.app, 'boss@example.com', 'admin-password');
      const event = await createEvent(ctx, login as never);

      const create = await request(ctx.app)
        .post('/api/events')
        .set('Cookie', cookieHeader(login))
        .send({ code: 'X-1', name: 'X', venue: 'V', category: 'concert', startsAt: ctx.clock.inDays(5), price: 1, seatsAvailable: 1 });
      const update = await request(ctx.app).put(`/api/events/${event.id}`).set('Cookie', cookieHeader(login)).send({ name: 'Renamed' });
      const remove = await request(ctx.app).delete(`/api/events/${event.id}`).set('Cookie', cookieHeader(login));
      expect([create.status, update.status, remove.status]).toEqual([403, 403, 403]);

      const still = await request(ctx.app).get(`/api/events/${event.id}`).set('Cookie', cookieHeader(login));
      expect(still.status).toBe(200);
      expect(still.body.name).not.toBe('Renamed');

      const realDelete = await request(ctx.app)
        .delete(`/api/events/${event.id}`)
        .set('Cookie', cookieHeader(login))
        .set('X-CSRF-Token', login.csrfToken);
      expect(realDelete.status).toBe(204);
    });

    it('Bearer requests (API clients) need no CSRF token: browsers never add that header', async () => {
      const admin = await createAdmin(ctx);
      const event = await createEvent(ctx, admin);
      const session = await registerUser(ctx.app);
      const res = await request(ctx.app).post(`/api/events/${event.id}/book`).set('Authorization', bearer(session)).send({ tickets: 1 });
      expect(res.status).toBe(201);
    });

    it('refuses tokens issued without a token id or CSRF claim (not revocable)', async () => {
      const { session } = await customer();
      const now = Math.floor(ctx.clock.now().getTime() / 1000);
      const legacy = jwt.sign({ role: 'user', iat: now }, TEST_SECRET, { subject: String(session.user.id), expiresIn: '8h' });
      const noCsrf = jwt.sign({ role: 'user', iat: now }, TEST_SECRET, { subject: String(session.user.id), expiresIn: '8h', jwtid: 'abc' });

      for (const token of [legacy, noCsrf]) {
        expect((await request(ctx.app).get('/api/events').set('Authorization', bearer(token))).status).toBe(401);
        expect((await request(ctx.app).get('/api/events').set('Cookie', `tb_session=${token}`)).status).toBe(401);
      }
    });
  });

  describe('logout', () => {
    async function logout(login: BrowserLogin) {
      return request(ctx.app).post('/api/auth/logout').set('Cookie', cookieHeader(login)).set('X-CSRF-Token', login.csrfToken);
    }

    it('revokes the token on the server and clears both cookies', async () => {
      const { login } = await customer();

      const res = await logout(login);
      expect(res.status).toBe(204);
      const cleared = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
      expect(findCookie(cleared, 'tb_session')).toMatch(/tb_session=;.*Path=\/;.*Expires=Thu, 01 Jan 1970/);
      expect(findCookie(cleared, 'tb_csrf')).toMatch(/tb_csrf=;.*Path=\/;.*Expires=Thu, 01 Jan 1970/);

      // The old cookie, or a copy of the token, no longer works anywhere.
      expect((await request(ctx.app).get('/api/auth/me').set('Cookie', cookieHeader(login))).status).toBe(401);
      expect((await request(ctx.app).get('/api/events').set('Cookie', cookieHeader(login))).status).toBe(401);
      expect((await request(ctx.app).get('/api/events').set('Authorization', bearer(login.token))).status).toBe(401);
    });

    it('a revoked token stays revoked after the server restarts', async () => {
      const { login } = await customer();
      await logout(login);
      ctx.reopen();
      expect((await request(ctx.app).get('/api/events').set('Authorization', bearer(login.token))).status).toBe(401);
    });

    it('ends only that session: the same user\'s other logins keep working', async () => {
      const { session, login } = await customer();
      await logout(login);
      expect((await request(ctx.app).get('/api/events').set('Authorization', bearer(session))).status).toBe(200);
    });

    it('works for Bearer clients too', async () => {
      const session = await registerUser(ctx.app);
      const res = await request(ctx.app).post('/api/auth/logout').set('Authorization', bearer(session));
      expect(res.status).toBe(204);
      expect((await request(ctx.app).get('/api/events').set('Authorization', bearer(session))).status).toBe(401);
    });

    it('needs the CSRF token, so another site can\'t log the user out', async () => {
      const { login } = await customer();
      const res = await request(ctx.app).post('/api/auth/logout').set('Cookie', cookieHeader(login));
      expect(res.status).toBe(403);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect((await request(ctx.app).get('/api/auth/me').set('Cookie', cookieHeader(login))).status).toBe(200);
    });

    it('without a session is 401', async () => {
      expect((await request(ctx.app).post('/api/auth/logout')).status).toBe(401);
    });

    it('forgets revoked tokens once they would have expired anyway', async () => {
      const { login } = await customer();
      await logout(login);
      const revoked = new RevokedTokenRepository(ctx.db);
      expect(revoked.count()).toBe(1);

      ctx.clock.advance(9 * HOUR); // past the 8-hour lifetime
      const later = await browserLogin(ctx.app, 'asha@example.com', 'correct-horse');
      await logout(later);
      expect(revoked.count()).toBe(1); // the first entry was pruned, the new one kept
      expect(revoked.isRevoked((jwt.decode(later.token) as jwt.JwtPayload).jti!)).toBe(true);
    });

    it('a logged-out customer can log in again', async () => {
      const { login } = await customer();
      await logout(login);
      const again = await browserLogin(ctx.app, 'asha@example.com', 'correct-horse');
      expect((await request(ctx.app).get('/api/auth/me').set('Cookie', cookieHeader(again))).status).toBe(200);
    });
  });

  describe('security headers', () => {
    it('API responses get a lock-down CSP, no caching and the standard headers', async () => {
      const res = await request(ctx.app).get('/api/health');
      expect(res.headers['content-security-policy']).toBe(API_CSP);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['referrer-policy']).toBe('no-referrer');
      expect(res.headers['cross-origin-opener-policy']).toBe('same-origin');
      expect(res.headers['cross-origin-resource-policy']).toBe('same-origin');
      expect(res.headers['permissions-policy']).toContain('camera=()');
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['strict-transport-security']).toBeUndefined(); // only over HTTPS
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('errors and authenticated data get them too', async () => {
      const notFound = await request(ctx.app).get('/api/nope');
      expect(notFound.headers['content-security-policy']).toBe(API_CSP);
      expect(notFound.headers['x-frame-options']).toBe('DENY');

      const session = await registerUser(ctx.app);
      const mine = await request(ctx.app).get('/api/bookings/me').set('Authorization', bearer(session));
      expect(mine.status).toBe(200);
      expect(mine.headers['cache-control']).toBe('no-store');
    });
  });
});

describe('security headers on the served web app', () => {
  let dir: string;
  let db: DB;
  let app: Express;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'ticketbooth-csp-'));
    const dist = join(dir, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html><title>Ticketbooth</title><div id="root"></div>');
    writeFileSync(join(dist, 'assets', 'index-abc123.js'), 'console.log("app");');
    db = openDatabase(join(dir, 'test.db'));
    app = createApp({ db, clock: new FakeClock(), jwtSecret: TEST_SECRET, bcryptRounds: 4, staticDir: dist });
  });

  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('pages get a CSP that only runs the app\'s own scripts', async () => {
    for (const path of ['/', '/bookings', '/admin']) {
      const res = await request(app).get(path);
      expect(res.status).toBe(200);
      expect(res.headers['content-security-policy']).toBe(PAGE_CSP);
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    }
  });

  it('the page CSP forbids inline scripts, eval, plugins, <base> tricks and framing', () => {
    const directives = Object.fromEntries(
      PAGE_CSP.split('; ').map((d) => {
        const [name, ...values] = d.split(' ');
        return [name, values];
      }),
    );
    expect(directives['script-src']).toEqual(["'self'"]);
    expect(PAGE_CSP).not.toContain('unsafe-inline');
    expect(PAGE_CSP).not.toContain('unsafe-eval');
    expect(directives['object-src']).toEqual(["'none'"]);
    expect(directives['base-uri']).toEqual(["'none'"]);
    expect(directives['frame-ancestors']).toEqual(["'none'"]);
    expect(directives['connect-src']).toEqual(["'self'"]);
  });

  it('scripts keep their long-lived caching (the API no-store rule doesn\'t apply)', async () => {
    const res = await request(app).get('/assets/index-abc123.js');
    expect(res.headers['cache-control']).toContain('immutable');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
