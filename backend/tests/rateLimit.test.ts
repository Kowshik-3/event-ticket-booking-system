import type { Express } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { DEFAULT_AUTH_RATE_LIMITS, RateLimiter } from '../src/http/rateLimit';
import { bearer, createTestContext, FakeClock, registerUser, TEST_SECRET, type TestContext } from './helpers';

const MINUTE = 60 * 1000;
const PASSWORD = 'correct-horse';

describe('auth rate limits (TB-04)', () => {
  let ctx: TestContext;
  let email: string;

  beforeEach(async () => {
    ctx = createTestContext();
    email = (await registerUser(ctx.app, { password: PASSWORD })).user.email;
  });
  afterEach(() => ctx.close());

  /** An app behind a trusted proxy on this machine (supertest connects over loopback), so tests can act as different clients. */
  const proxiedApp = (): Express =>
    createApp({ db: ctx.db, clock: ctx.clock, jwtSecret: TEST_SECRET, bcryptRounds: 4, logger: { error: () => {} }, trustProxy: 'loopback' });

  const login = (app: Express, body: { email: string; password: string }, ip?: string) => {
    const req = request(app).post('/api/auth/login');
    if (ip) req.set('X-Forwarded-For', ip);
    return req.send(body);
  };
  const register = (app: Express, n: number, ip?: string) => {
    const req = request(app).post('/api/auth/register');
    if (ip) req.set('X-Forwarded-For', ip);
    return req.send({ name: 'Rate Test', email: `rate${n}-${Date.now()}@example.com`, password: 'long-enough-pw' });
  };
  const failLogins = async (app: Express, times: number, account = email, ip?: string) => {
    for (let i = 0; i < times; i++) {
      expect((await login(app, { email: account, password: 'wrong-password' }, ip)).status).toBe(401);
    }
  };

  describe('login, per account', () => {
    it('allows 5 failed attempts, then answers 429 with a clear message and Retry-After', async () => {
      await failLogins(ctx.app, 5);

      const res = await login(ctx.app, { email, password: 'wrong-password' });

      expect(res.status).toBe(429);
      expect(res.body).toEqual({
        error: 'Too many failed login attempts. Please wait and try again in 15 minutes.',
        retryAfterSeconds: 900,
      });
      expect(res.headers['retry-after']).toBe('900');
    });

    it('blocks the right password too while locked, so guessing gains nothing; it works again after the wait', async () => {
      await failLogins(ctx.app, 5);
      expect((await login(ctx.app, { email, password: PASSWORD })).status).toBe(429);

      ctx.clock.advance(10 * MINUTE);
      const later = await login(ctx.app, { email, password: PASSWORD });
      expect(later.status).toBe(429);
      expect(later.body.error).toMatch(/try again in 5 minutes\.$/);

      ctx.clock.advance(5 * MINUTE);
      const res = await login(ctx.app, { email, password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.headers['set-cookie']).toEqual(expect.arrayContaining([expect.stringMatching(/^tb_session=/)]));
    });

    it('says "in a minute" when less than a minute is left', async () => {
      await failLogins(ctx.app, 5);
      ctx.clock.advance(15 * MINUTE - 30 * 1000);
      const res = await login(ctx.app, { email, password: PASSWORD });
      expect(res.body.error).toBe('Too many failed login attempts. Please wait and try again in a minute.');
      expect(res.body.retryAfterSeconds).toBe(30);
    });

    it('lets a person who mistypes a few times log in, and a successful login clears their failures', async () => {
      await failLogins(ctx.app, 4);
      expect((await login(ctx.app, { email, password: PASSWORD })).status).toBe(200);

      await failLogins(ctx.app, 4); // would be 8 in a row without the reset
      expect((await login(ctx.app, { email, password: PASSWORD })).status).toBe(200);
    });

    it('treats the email case-insensitively, so changing case does not bypass the limit', async () => {
      await failLogins(ctx.app, 5, email.toUpperCase());
      expect((await login(ctx.app, { email, password: 'wrong-password' })).status).toBe(429);
    });

    it('does not lock other accounts on the same network', async () => {
      const other = await registerUser(ctx.app, { password: PASSWORD });
      await failLogins(ctx.app, 5);

      expect((await login(ctx.app, { email: other.user.email, password: PASSWORD })).status).toBe(200);
    });

    it('does not let an attacker elsewhere lock the real user out', async () => {
      const app = proxiedApp();
      await failLogins(app, 5, email, '203.0.113.9');

      expect((await login(app, { email, password: 'wrong-password' }, '203.0.113.9')).status).toBe(429);
      expect((await login(app, { email, password: PASSWORD }, '198.51.100.20')).status).toBe(200);
    });

    it('counts unknown emails the same way, without revealing whether they exist', async () => {
      await failLogins(ctx.app, 5, 'nobody@example.com');
      const res = await login(ctx.app, { email: 'nobody@example.com', password: 'whatever' });
      expect(res.status).toBe(429);
      expect(res.body.error).toBe('Too many failed login attempts. Please wait and try again in 15 minutes.');
    });

    it('does not count malformed requests, which never reach the password check', async () => {
      for (let i = 0; i < 10; i++) {
        expect((await request(ctx.app).post('/api/auth/login').send({ email })).status).toBe(400);
      }
      expect((await login(ctx.app, { email, password: PASSWORD })).status).toBe(200);
    });

    it('holds under parallel attempts: at most 5 password checks, the rest get 429', async () => {
      const results = await Promise.all(
        Array.from({ length: 12 }, () => login(ctx.app, { email, password: 'wrong-password' })),
      );
      const statuses = results.map((r) => r.status).sort();
      expect(statuses.filter((s) => s === 401)).toHaveLength(5);
      expect(statuses.filter((s) => s === 429)).toHaveLength(7);
    });
  });

  describe('login, per network address', () => {
    it('stops one address trying many accounts after 30 failures', async () => {
      for (let i = 0; i < 6; i++) await failLogins(ctx.app, 5, `victim${i}@example.com`);

      const res = await login(ctx.app, { email: 'fresh@example.com', password: 'guess' });
      expect(res.status).toBe(429);
      expect(res.body.error).toMatch(/^Too many failed login attempts\./);
      expect((await login(ctx.app, { email, password: PASSWORD })).status).toBe(429);

      ctx.clock.advance(15 * MINUTE);
      expect((await login(ctx.app, { email, password: PASSWORD })).status).toBe(200);
    });

    it('never counts successful logins, so a busy shared network is not blocked', async () => {
      for (let i = 0; i < 40; i++) {
        expect((await login(ctx.app, { email, password: PASSWORD })).status).toBe(200);
      }
    });
  });

  describe('registration', () => {
    it('allows 20 sign-ups an hour from one address, then 429 with a clear message', async () => {
      for (let i = 1; i < 20; i++) expect((await register(ctx.app, i)).status).toBe(201); // +1 in beforeEach

      const res = await register(ctx.app, 21);

      expect(res.status).toBe(429);
      expect(res.body.error).toBe(
        'Too many accounts have been created from your network recently. Please wait and try again in 60 minutes.',
      );
      expect(res.headers['retry-after']).toBe('3600');

      ctx.clock.advance(60 * MINUTE);
      expect((await register(ctx.app, 22)).status).toBe(201);
    });

    it('counts duplicate-email attempts (email probing) but not invalid forms', async () => {
      for (let i = 0; i < 10; i++) {
        expect((await request(ctx.app).post('/api/auth/register').send({ email: 'bad' })).status).toBe(400);
      }
      for (let i = 1; i < 20; i++) {
        const res = await request(ctx.app).post('/api/auth/register').send({ name: 'Again', email, password: 'long-enough-pw' });
        expect(res.status).toBe(409);
      }
      expect((await register(ctx.app, 99)).status).toBe(429);
    });

    it('keeps limits separate per client address behind a trusted proxy', async () => {
      const app = proxiedApp();
      for (let i = 0; i < 20; i++) expect((await register(app, 100 + i, '203.0.113.1')).status).toBe(201);
      expect((await register(app, 200, '203.0.113.1')).status).toBe(429);
      expect((await register(app, 201, '203.0.113.2')).status).toBe(201);
    });
  });

  describe('proxy headers (spoofing)', () => {
    const appTrusting = (trustProxy: false | string) =>
      createApp({ db: ctx.db, clock: ctx.clock, jwtSecret: TEST_SECRET, bcryptRounds: 4, logger: { error: () => {} }, trustProxy });

    /** Five failures, each claiming a different address, then the right password from yet another. */
    async function spoofedAttempts(app: Express, header: (i: number) => string) {
      for (let i = 0; i < 5; i++) {
        expect((await login(app, { email, password: 'wrong' }, header(i))).status).toBe(401);
      }
      return (await login(app, { email, password: PASSWORD }, header(99))).status;
    }

    it('ignores X-Forwarded-For by default, so a client connecting directly cannot change its address', async () => {
      expect(await spoofedAttempts(ctx.app, (i) => `198.51.100.${i}`)).toBe(429);
    });

    it('ignores X-Forwarded-For from a connection that is not a trusted proxy (directly exposed API)', async () => {
      // Trusts only 10.0.0.1; this test connects from 127.0.0.1, like an outside client hitting the API directly.
      expect(await spoofedAttempts(appTrusting('10.0.0.1'), (i) => `198.51.100.${i}`)).toBe(429);
    });

    it('behind a trusted proxy, uses the address the proxy appended, not forged entries before it', async () => {
      // The proxy appends the real client (203.0.113.7) after whatever the client sent.
      expect(await spoofedAttempts(appTrusting('loopback'), (i) => `6.6.6.${i}, 203.0.113.7`)).toBe(429);
    });
  });

  it('leaves other endpoints alone', async () => {
    await failLogins(ctx.app, 5);
    const session = await registerUser(ctx.app);
    expect((await request(ctx.app).get('/api/events').set('Authorization', bearer(session))).status).toBe(200);
    expect((await request(ctx.app).get('/api/health')).status).toBe(200);
  });

  it('can be turned off (authRateLimits: false)', async () => {
    const app = createApp({ db: ctx.db, clock: ctx.clock, jwtSecret: TEST_SECRET, bcryptRounds: 4, authRateLimits: false });
    await failLogins(app, 8);
    expect((await login(app, { email, password: PASSWORD })).status).toBe(200);
  });

  it('uses the documented defaults', () => {
    expect(DEFAULT_AUTH_RATE_LIMITS).toEqual({
      loginPerAccount: { max: 5, windowMs: 15 * MINUTE },
      loginPerIp: { max: 30, windowMs: 15 * MINUTE },
      registerPerIp: { max: 20, windowMs: 60 * MINUTE },
    });
  });
});

describe('RateLimiter', () => {
  it('counts per key in fixed windows', () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter({ max: 2, windowMs: 1000 }, clock);
    limiter.hit('a');
    limiter.hit('a');
    expect(limiter.retryAfter('a')).toBe(1);
    expect(limiter.retryAfter('b')).toBe(0);
    clock.advance(1000);
    expect(limiter.retryAfter('a')).toBe(0);
  });

  it('undo takes back a hit and reset clears a key', () => {
    const limiter = new RateLimiter({ max: 1, windowMs: 1000 }, new FakeClock());
    limiter.hit('a');
    limiter.undo('a');
    expect(limiter.retryAfter('a')).toBe(0);
    expect(limiter.size).toBe(0);
    limiter.hit('a');
    limiter.reset('a');
    expect(limiter.retryAfter('a')).toBe(0);
  });

  it('keeps memory bounded: prunes expired windows, then drops the oldest', () => {
    const clock = new FakeClock();
    const limiter = new RateLimiter({ max: 1, windowMs: 1000 }, clock, 3);
    limiter.hit('old1');
    limiter.hit('old2');
    clock.advance(1000);
    limiter.hit('a');
    limiter.hit('b'); // full: the two expired ones are pruned
    expect(limiter.size).toBe(2);
    limiter.hit('c');
    limiter.hit('d'); // full of live windows: the oldest ('a') goes
    expect(limiter.size).toBe(3);
    expect(limiter.retryAfter('a')).toBe(0);
    expect(limiter.retryAfter('d')).toBe(1);
  });
});
