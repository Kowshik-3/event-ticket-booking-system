import { Router, type Request } from 'express';
import type { Clock } from '../domain/clock';
import type { AuthService } from '../services/authService';
import { presentUser } from '../http/presenters';
import { DEFAULT_AUTH_RATE_LIMITS, RateLimiter, tooManyRequests, type AuthRateLimits } from '../http/rateLimit';
import { parseWith } from '../http/validation';
import { loginSchema, registerSchema } from './schemas';

/** The client's address. Behind a reverse proxy this needs `TRUST_PROXY`, or every client looks the same. */
const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? 'unknown';

export function authRoutes(auth: AuthService, clock: Clock, limits: AuthRateLimits | false = DEFAULT_AUTH_RATE_LIMITS): Router {
  const router = Router();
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
    const { token, user } = await auth.register(input);
    res.status(201).json({ token, user: presentUser(user) });
  });

  router.post('/login', async (req, res) => {
    const input = parseWith(loginSchema, req.body ?? {});
    if (!limiters) {
      const { token, user } = await auth.login(input);
      res.json({ token, user: presentUser(user) });
      return;
    }

    const ip = clientIp(req);
    const account = `${ip}|${input.email.trim().toLowerCase()}`;
    const wait = Math.max(limiters.loginPerAccount.retryAfter(account), limiters.loginPerIp.retryAfter(ip));
    if (wait) throw tooManyRequests('Too many failed login attempts.', wait);

    // Counted before the (slow) password check, so parallel attempts can't all slip
    // through; a successful login takes its attempt back.
    limiters.loginPerAccount.hit(account);
    limiters.loginPerIp.hit(ip);
    const { token, user } = await auth.login(input);
    limiters.loginPerAccount.reset(account);
    limiters.loginPerIp.undo(ip);
    res.json({ token, user: presentUser(user) });
  });

  return router;
}
