import { Router } from 'express';
import type { AuthService } from '../services/authService';
import { presentUser } from '../http/presenters';
import { parseWith } from '../http/validation';
import { loginSchema, registerSchema } from './schemas';

export function authRoutes(auth: AuthService): Router {
  const router = Router();

  router.post('/register', (req, res) => {
    // Only name, email and password are read: a "role" in the body is ignored.
    const input = parseWith(registerSchema, req.body ?? {});
    const { token, user } = auth.register(input);
    res.status(201).json({ token, user: presentUser(user) });
  });

  router.post('/login', (req, res) => {
    const input = parseWith(loginSchema, req.body ?? {});
    const { token, user } = auth.login(input);
    res.json({ token, user: presentUser(user) });
  });

  return router;
}
