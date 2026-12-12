import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEV_ONLY_JWT_SECRET, loadConfig, MIN_PRODUCTION_SECRET_LENGTH, parseTrustProxy } from '../src/config';
import { hasAtMostTwoDecimals, paiseToRupees, rupeesToPaise } from '../src/domain/money';
import { escapeLike } from '../src/repositories/eventRepository';
import { SAMPLE_EVENTS, seedDatabase } from '../src/scripts/seedData';
import { bearer, book, createAdmin, createEvent, createTestContext, registerUser, sessionFrom, type TestContext } from './helpers';

describe('infrastructure', () => {
  let ctx: TestContext;
  beforeEach(() => {
    ctx = createTestContext();
  });
  afterEach(() => ctx.close());

  describe('persistence', () => {
    it('keeps data written through the API after the database is closed and reopened (AC18)', async () => {
      const admin = await createAdmin(ctx);
      const customer = await registerUser(ctx.app, { email: 'persist@example.com', password: 'correct-horse' });
      const event = await createEvent(ctx, admin, { code: 'KEEP-ME', seatsAvailable: 10 });
      await book(ctx, customer, event.id, 4);

      ctx.reopen();

      const login = await request(ctx.app)
        .post('/api/auth/login')
        .send({ email: 'persist@example.com', password: 'correct-horse' });
      expect(login.status).toBe(200);
      const events = await request(ctx.app).get('/api/events').set('Authorization', bearer(sessionFrom(login)));
      expect(events.body).toEqual([expect.objectContaining({ code: 'KEEP-ME', seatsAvailable: 6 })]);
      const mine = await request(ctx.app).get('/api/bookings/me').set('Authorization', bearer(sessionFrom(login)));
      expect(mine.body).toHaveLength(1);
    });

    it('enforces non-negative seats at the database level', () => {
      expect(() =>
        ctx.db
          .prepare(
            `INSERT INTO events (code, name, venue, category, starts_at, price_cents, seats_available, created_at, updated_at)
             VALUES ('NEG', 'n', 'v', 'concert', '2030-02-01T00:00:00.000Z', 0, -1, 'x', 'x')`,
          )
          .run(),
      ).toThrow(/CHECK/);
    });
  });

  describe('HTTP edge cases', () => {
    it('returns 404 with the method and path for an unknown route (E24)', async () => {
      const res = await request(ctx.app).get('/api/nope');
      expect(res.status).toBe(404);
      expect(res.body).toEqual({ error: 'No route for GET /api/nope' });
    });

    it('allows only the configured CORS origin', async () => {
      const res = await request(ctx.app).get('/api/health').set('Origin', 'http://localhost:5173');
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    });

    it('does not advertise Express', async () => {
      const res = await request(ctx.app).get('/api/health');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });
  });

  describe('seed', () => {
    it('creates one admin and the seven sample events, and is safe to run twice (F14)', async () => {
      const admin = { email: 'Admin@Example.com', password: 'seed-password', name: 'Box Office' };

      const first = seedDatabase(ctx.db, ctx.clock, admin, 4);
      const second = seedDatabase(ctx.db, ctx.clock, admin, 4);

      expect(first.adminCreated).toBe(true);
      expect(first.eventsCreated).toHaveLength(7);
      expect(second.adminCreated).toBe(false);
      expect(second.eventsCreated).toEqual([]);
      expect(second.eventsSkipped).toHaveLength(7);

      const login = await request(ctx.app)
        .post('/api/auth/login')
        .send({ email: 'admin@example.com', password: 'seed-password' });
      expect(login.body.user.role).toBe('admin');

      const events = await request(ctx.app).get('/api/events').set('Authorization', bearer(sessionFrom(login)));
      expect(events.body.map((e: { code: string }) => e.code)).toEqual(SAMPLE_EVENTS.map((e) => e.code));
      expect(events.body.find((e: { code: string }) => e.code === 'TUGHLAQ').seatsAvailable).toBe(0);
    });
  });

  describe('config', () => {
    const STRONG_SECRET = 'x'.repeat(MIN_PRODUCTION_SECRET_LENGTH);

    it('requires JWT_SECRET in production', () => {
      expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow('JWT_SECRET must be set');
      expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: '   ' })).toThrow('JWT_SECRET must be set');
    });

    it('rejects a short JWT_SECRET in production', () => {
      expect(() =>
        loadConfig({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(MIN_PRODUCTION_SECRET_LENGTH - 1) }),
      ).toThrow(`at least ${MIN_PRODUCTION_SECRET_LENGTH} characters`);
    });

    it('rejects the development fallback secret in production', () => {
      expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: DEV_ONLY_JWT_SECRET })).toThrow(
        'development fallback',
      );
    });

    it('accepts a strong JWT_SECRET in production and never flags the dev secret', () => {
      expect(loadConfig({ NODE_ENV: 'production', JWT_SECRET: STRONG_SECRET })).toMatchObject({
        isProduction: true,
        jwtSecret: STRONG_SECRET,
        usingDevSecret: false,
      });
    });

    describe('compiled production build (productionBuild: true)', () => {
      const build = { productionBuild: true };

      it('defaults NODE_ENV to production', () => {
        expect(loadConfig({ JWT_SECRET: STRONG_SECRET }, build)).toMatchObject({ nodeEnv: 'production', isProduction: true });
      });

      it.each(['development', 'test', 'staging', 'production', ''])(
        'requires JWT_SECRET even when NODE_ENV=%j',
        (nodeEnv) => {
          expect(() => loadConfig({ NODE_ENV: nodeEnv }, build)).toThrow(
            'JWT_SECRET must be set for the production build',
          );
        },
      );

      it('rejects a short secret even when NODE_ENV=development', () => {
        expect(() =>
          loadConfig({ NODE_ENV: 'development', JWT_SECRET: 'x'.repeat(MIN_PRODUCTION_SECRET_LENGTH - 1) }, build),
        ).toThrow(`at least ${MIN_PRODUCTION_SECRET_LENGTH} characters for the production build`);
      });

      it('rejects the development fallback even when NODE_ENV=development', () => {
        expect(() => loadConfig({ NODE_ENV: 'development', JWT_SECRET: DEV_ONLY_JWT_SECRET }, build)).toThrow(
          'must not be the development fallback secret for the production build',
        );
      });

      it('never uses the development fallback, whatever NODE_ENV says', () => {
        const config = loadConfig({ NODE_ENV: 'development', JWT_SECRET: STRONG_SECRET }, build);
        expect(config).toMatchObject({ nodeEnv: 'development', jwtSecret: STRONG_SECRET, usingDevSecret: false });
      });
    });

    it('lets only the source (dev) startup use the fallback when NODE_ENV=development', () => {
      expect(loadConfig({ NODE_ENV: 'development' })).toMatchObject({ usingDevSecret: true });
      expect(loadConfig({ NODE_ENV: 'development' }, { productionBuild: false })).toMatchObject({ usingDevSecret: true });
    });

    it('uses the development fallback secret only outside production', () => {
      expect(loadConfig({})).toMatchObject({
        nodeEnv: 'development',
        isProduction: false,
        jwtSecret: DEV_ONLY_JWT_SECRET,
        usingDevSecret: true,
      });
    });

    it('reads STATIC_DIR, and leaves it unset by default', () => {
      expect(loadConfig({}).staticDir).toBeUndefined();
      expect(loadConfig({ STATIC_DIR: ' ../frontend/dist ' }).staticDir).toBe('../frontend/dist');
    });

    it('applies documented defaults', () => {
      expect(loadConfig({})).toMatchObject({
        port: 4000,
        dbPath: './data/ticketbooth.db',
        jwtExpiresIn: '8h',
        clientOrigin: 'http://localhost:5173',
      });
    });

    it('rejects an invalid port', () => {
      expect(() => loadConfig({ PORT: 'abc' })).toThrow('PORT');
    });

    it('COOKIE_SECURE: Secure session cookies in production, plain HTTP allowed in development (TB-17)', () => {
      expect(loadConfig({}).secureCookies).toBe(false);
      expect(loadConfig({ NODE_ENV: 'production', JWT_SECRET: STRONG_SECRET }).secureCookies).toBe(true);
      expect(loadConfig({ JWT_SECRET: STRONG_SECRET }, { productionBuild: true }).secureCookies).toBe(true);
      expect(loadConfig({ NODE_ENV: 'production', JWT_SECRET: STRONG_SECRET, COOKIE_SECURE: 'false' }).secureCookies).toBe(false);
      expect(loadConfig({ COOKIE_SECURE: ' TRUE ' }).secureCookies).toBe(true);
      expect(() => loadConfig({ COOKIE_SECURE: 'yes' })).toThrow('COOKIE_SECURE must be "true" or "false"');
    });
  });

  describe('helpers', () => {
    it('converts money without floating-point error', () => {
      expect(rupeesToPaise(1499.5)).toBe(149950);
      expect(rupeesToPaise(0.29)).toBe(29);
      expect(paiseToRupees(449850)).toBe(4498.5);
      expect(hasAtMostTwoDecimals(10.12)).toBe(true);
      expect(hasAtMostTwoDecimals(10.123)).toBe(false);
    });

    it('escapes LIKE wildcards', () => {
      expect(escapeLike('50%_off\\')).toBe('50\\%\\_off\\\\');
    });
  });
});

describe('TRUST_PROXY (TB-04)', () => {
  it.each([
    [undefined, false],
    ['', false],
    ['false', false],
    ['loopback', 'loopback'],
    [' 10.0.0.0/8 ', '10.0.0.0/8'],
    ['loopback,10.0.0.5', 'loopback, 10.0.0.5'],
    ['uniquelocal', 'uniquelocal'],
    ['::1', '::1'],
  ] as const)('accepts proxy addresses: %j → %j', (value, expected) => {
    expect(parseTrustProxy(value)).toBe(expected);
  });

  it.each(['true', 'TRUE', '1', '2', 'loopback, 1'])('refuses %j, which would believe forged X-Forwarded-For headers', (value) => {
    expect(() => parseTrustProxy(value)).toThrow(/is not allowed: it would let clients fake their address.*TRUST_PROXY=loopback/);
  });

  it('refuses values Express cannot parse, with a clear message instead of a crash later', () => {
    expect(() => parseTrustProxy('my-proxy')).toThrow('TRUST_PROXY is not valid (invalid IP address: my-proxy)');
    expect(() => loadConfig({ TRUST_PROXY: '10.0.0.0/99' })).toThrow('TRUST_PROXY is not valid');
  });

  it('is off unless configured', () => {
    expect(loadConfig({}).trustProxy).toBe(false);
    expect(loadConfig({ TRUST_PROXY: 'loopback' }).trustProxy).toBe('loopback');
  });
});
