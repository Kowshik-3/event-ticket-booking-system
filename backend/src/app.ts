import cors from 'cors';
import express, { type Express } from 'express';
import type { DB } from './db/connection';
import { systemClock, type Clock } from './domain/clock';
import { requireAuth } from './http/auth';
import { errorHandler, notFoundHandler, type ErrorLogger } from './http/errors';
import { healthCheck } from './http/health';
import { REQUEST_ID_HEADER, requestId, requestLogger, type RequestLogSink } from './http/requestLogging';
import { DEFAULT_AUTH_RATE_LIMITS, type AuthRateLimits } from './http/rateLimit';
import { securityHeaders } from './http/securityHeaders';
import { staticFrontend } from './http/staticFrontend';
import { BookingRepository } from './repositories/bookingRepository';
import { EventRepository } from './repositories/eventRepository';
import { RevokedTokenRepository } from './repositories/revokedTokenRepository';
import { UserRepository } from './repositories/userRepository';
import { authRoutes } from './routes/authRoutes';
import { bookingRoutes } from './routes/bookingRoutes';
import { eventRoutes } from './routes/eventRoutes';
import { AuthService } from './services/authService';
import { BookingService } from './services/bookingService';
import { EventService } from './services/eventService';

export interface AppDependencies {
  db: DB;
  jwtSecret: string;
  jwtExpiresIn?: string;
  /**
   * A browser origin allowed to call the API with CORS, for Bearer-token clients on
   * another origin. Never with cookies (no Access-Control-Allow-Credentials). false = no
   * CORS at all. Defaults to the Vite dev server origin.
   */
  clientOrigin?: string | false;
  clock?: Clock;
  /** bcrypt cost factor. 10 by default; tests lower it to stay fast. */
  bcryptRounds?: number;
  logger?: ErrorLogger;
  /** Where to write one entry per request (the server writes JSON lines). Omit for no request logs. */
  requestLog?: RequestLogSink;
  /** Built frontend to serve from the same origin (production). Omit for API only. */
  staticDir?: string;
  /** Limits on login and registration attempts. Defaults to DEFAULT_AUTH_RATE_LIMITS; false turns them off. */
  authRateLimits?: AuthRateLimits | false;
  /** Trusted reverse-proxy addresses (Express "trust proxy"), so req.ip is the real client. Off by default. */
  trustProxy?: false | string;
  /**
   * The site is served over HTTPS: session cookies are marked Secure and HSTS is sent.
   * On in production (COOKIE_SECURE); off by default so plain-HTTP development works.
   */
  secureCookies?: boolean;
}

/**
 * Builds the Express app from its dependencies. No globals: every test gets its own
 * database file and clock.
 */
export function createApp(deps: AppDependencies): Express {
  const clock = deps.clock ?? systemClock;

  const users = new UserRepository(deps.db);
  const events = new EventRepository(deps.db);
  const bookings = new BookingRepository(deps.db);

  const authService = new AuthService(
    users,
    clock,
    {
      jwtSecret: deps.jwtSecret,
      jwtExpiresIn: deps.jwtExpiresIn ?? '8h',
      bcryptRounds: deps.bcryptRounds ?? 10,
    },
    new RevokedTokenRepository(deps.db),
  );
  const secureCookies = deps.secureCookies ?? false;
  const eventService = new EventService(events, clock, bookings, deps.db);
  const bookingService = new BookingService(deps.db, events, bookings, clock);

  const logger = deps.logger ?? console;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', deps.trustProxy ?? false);
  app.use(requestId);
  app.use(securityHeaders({ hsts: secureCookies }));
  if (deps.requestLog) app.use(requestLogger(deps.requestLog));
  const clientOrigin = deps.clientOrigin ?? 'http://localhost:5173';
  if (clientOrigin) {
    // credentials: false (the default) is deliberate: no other origin may use the session cookies.
    app.use(cors({ origin: clientOrigin, credentials: false, exposedHeaders: [REQUEST_ID_HEADER] }));
  }
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', healthCheck(deps.db, logger));

  const authenticated = requireAuth(authService, { secureCookies });
  app.use(
    '/api/auth',
    authRoutes(authService, clock, {
      requireAuth: authenticated,
      limits: deps.authRateLimits ?? DEFAULT_AUTH_RATE_LIMITS,
      secureCookies,
    }),
  );
  app.use('/api/events', authenticated, eventRoutes(eventService, bookingService));
  app.use('/api/bookings', authenticated, bookingRoutes(bookingService));

  if (deps.staticDir) {
    app.use(staticFrontend(deps.staticDir));
  }

  app.use(notFoundHandler);
  app.use(errorHandler(logger));
  return app;
}
