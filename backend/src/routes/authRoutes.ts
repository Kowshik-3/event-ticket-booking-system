import { Router, type Request, type RequestHandler, type Response } from 'express';
import type { Clock } from '../domain/clock';
import type { AuthResult, AuthService } from '../services/authService';
import { currentUser } from '../http/auth';
import { presentUser } from '../http/presenters';
import { DEFAULT_AUTH_RATE_LIMITS, RateLimiter, tooManyRequests, type AuthRateLimits } from '../http/rateLimit';
import { clearSessionCookies, setSessionCookies } from '../http/sessionCookies';
import { parseWith } from '../http/validation';
import { loginSchema, registerSchema } from './schemas';

/** The client's address. Behind a reverse proxy this needs `TRUST_PROXY`, or every client looks the same. */
const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? 'unknown';

export interface AuthRouteOptions {
  /** The middleware that authenticates a request (needed by /me and /logout). */
  requireAuth: RequestHandler;
  limits?: AuthRateLimits | false;
  /** Mark the session cookies Secure (HTTPS only). On in production. */
  secureCookies?: boolean;
}

export function authRoutes(auth: AuthService, clock: Clock, options: AuthRouteOptions): Router {
  const { requireAuth, limits = DEFAULT_AUTH_RATE_LIMITS, secureCookies = false } = options;
  const router = Router();

  /**
   * Signs the browser in with the session cookies. The token is deliberately NOT in the
   * body: page scripts (including an injected one) never get to see it. API clients that
   * need a token for the Authorization header use POST /token instead.
   */
  const signIn = (res: Response, status: number, { token, user, session }: AuthResult) => {
    setSessionCookies(res, token, session, clock.now().getTime(), secureCookies);
    res.status(status).json({ user: presentUser(user), csrfToken: session.csrf });
  };
  const limiters = limits && {
    loginPerAccount: new RateLimiter(limits.loginPerAccount, clock),
    loginPerIp: new RateLimiter(limits.loginPerIp, clock),
    registerPerIp: new RateLimiter(limits.registerPerIp, clock),
  };

  router.post('/register', async (req, res) => {
    // Only name, email and password are read: a "role" in the body is ignored.
    const input = parseWith(registerSchema, req.body ?? {});
    if (limiters) {
      const ip = clientIp(req);
      const wait = limiters.registerPerIp.retryAfter(ip);
      if (wait) throw tooManyRequests('Too many accounts have been created from your network recently.', wait);
      limiters.registerPerIp.hit(ip);
    }
    signIn(res, 201, await auth.register(input));
  });

  /** Checks email and password under the login limits (shared by /login and /token, so using both doesn't double the guesses). */
  const checkCredentials = async (req: Request): Promise<AuthResult> => {
    const input = parseWith(loginSchema, req.body ?? {});
    if (!limiters) return auth.login(input);

    const ip = clientIp(req);
    const account = `${ip}|${input.email.trim().toLowerCase()}`;
    const wait = Math.max(limiters.loginPerAccount.retryAfter(account), limiters.loginPerIp.retryAfter(ip));
    if (wait) throw tooManyRequests('Too many failed login attempts.', wait);

    // Counted before the (slow) password check, so parallel attempts can't all slip
    // through; a successful login takes its attempt back.
    limiters.loginPerAccount.hit(account);
    limiters.loginPerIp.hit(ip);
    const result = await auth.login(input);
    limiters.loginPerAccount.reset(account);
    limiters.loginPerIp.undo(ip);
    return result;
  };

  router.post('/login', async (req, res) => {
    signIn(res, 200, await checkCredentials(req));
  });

  /**
   * For API clients (scripts, curl, other servers): the token in the body for
   * `Authorization: Bearer`, and no cookies. Same credentials and limits as /login.
   * Browsers don't need this; the web app never calls it.
   */
  router.post('/token', async (req, res) => {
    const { token, user, session } = await checkCredentials(req);
    res.json({
      token,
      tokenType: 'Bearer',
      expiresAt: new Date(session.exp * 1000).toISOString(),
      user: presentUser(user),
    });
  });

  /** Who is signed in, and the session's CSRF token (the web app checks this on start-up). */
  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: presentUser(currentUser(req)), csrfToken: req.authSession!.csrf });
  });

  /**
   * Ends this session on the server: the token is revoked, so it stops working at once
   * (even if it was copied), and the cookies are cleared. Needs the CSRF token like any change.
   */
  router.post('/logout', requireAuth, (req, res) => {
    auth.logout(req.authSession!);
    clearSessionCookies(res, secureCookies);
    res.status(204).end();
  });

  return router;
}
