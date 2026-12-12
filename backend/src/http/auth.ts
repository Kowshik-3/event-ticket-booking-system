import type { RequestHandler } from 'express';
import type { User } from '../domain/types';
import type { AuthService } from '../services/authService';
import { forbidden, unauthorized } from './errors';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `requireAuth`: the user freshly loaded from the database. */
      user?: User;
    }
  }
}

/** Requires `Authorization: Bearer <token>` for a user who still exists. */
export function requireAuth(auth: AuthService): RequestHandler {
  return (req, _res, next) => {
    const header = req.headers.authorization;
    const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
    if (!match) throw unauthorized('Authentication required');

    req.user = auth.authenticate(match[1]!);
    next();
  };
}

/** Uses the role stored in the database, not the one in the token. */
export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (req.user?.role !== 'admin') throw forbidden('Only admins can do that');
  next();
};

/** The authenticated user; only call after `requireAuth`. */
export function currentUser(req: { user?: User }): User {
  if (!req.user) throw unauthorized('Authentication required');
  return req.user;
}
