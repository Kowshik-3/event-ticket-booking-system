import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { isUniqueViolation } from '../db/connection';
import type { Clock } from '../domain/clock';
import type { User } from '../domain/types';
import type { UserRepository } from '../repositories/userRepository';
import { conflict, unauthorized } from '../http/errors';

export interface AuthSettings {
  jwtSecret: string;
  jwtExpiresIn: string;
  bcryptRounds: number;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthResult {
  token: string;
  user: User;
}

const INVALID_CREDENTIALS = 'Invalid email or password';
const INVALID_SESSION = 'Your session is invalid or has expired';

/** Registration, login and token handling. */
export class AuthService {
  /** Compared against when an email is unknown, so both failure paths take similar time. */
  private readonly dummyHash: string;

  constructor(
    private readonly users: UserRepository,
    private readonly clock: Clock,
    private readonly settings: AuthSettings,
  ) {
    this.dummyHash = bcrypt.hashSync('not-a-real-password', settings.bcryptRounds);
  }

  /** Always creates a customer: there is no way to become an admin through the API. */
  register(input: RegisterInput): AuthResult {
    const email = input.email.trim().toLowerCase();
    if (this.users.findByEmail(email)) {
      throw conflict('That email is already registered');
    }

    const passwordHash = bcrypt.hashSync(input.password, this.settings.bcryptRounds);
    try {
      const user = this.users.create({
        name: input.name.trim(),
        email,
        passwordHash,
        role: 'user',
        createdAt: this.clock.now().toISOString(),
      });
      return { token: this.issueToken(user), user };
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('That email is already registered');
      throw error;
    }
  }

  /** Same 401 for an unknown email and a wrong password, so emails can't be probed. */
  login(input: LoginInput): AuthResult {
    const user = this.users.findByEmail(input.email.trim().toLowerCase());
    const passwordMatches = bcrypt.compareSync(input.password, user?.passwordHash ?? this.dummyHash);
    if (!user || !passwordMatches) {
      throw unauthorized(INVALID_CREDENTIALS);
    }
    return { token: this.issueToken(user), user };
  }

  /** Signed token: `sub` = user id, `role` claim, expiry from settings. */
  issueToken(user: User): string {
    return jwt.sign(
      { role: user.role, iat: this.nowInSeconds() },
      this.settings.jwtSecret,
      {
        subject: String(user.id),
        expiresIn: this.settings.jwtExpiresIn as jwt.SignOptions['expiresIn'],
        algorithm: 'HS256',
      },
    );
  }

  /** Returns the user id from a valid token, or throws 401. */
  verifyToken(token: string): number {
    try {
      const payload = jwt.verify(token, this.settings.jwtSecret, {
        algorithms: ['HS256'],
        clockTimestamp: this.nowInSeconds(),
      });
      const userId = typeof payload === 'object' ? Number(payload.sub) : NaN;
      if (!Number.isInteger(userId) || userId <= 0) throw new Error('bad subject');
      return userId;
    } catch {
      throw unauthorized(INVALID_SESSION);
    }
  }

  /** Re-loads the user on every request, so deleted accounts and role changes apply at once. */
  authenticate(token: string): User {
    const user = this.users.findById(this.verifyToken(token));
    if (!user) throw unauthorized(INVALID_SESSION);
    return user;
  }

  private nowInSeconds(): number {
    return Math.floor(this.clock.now().getTime() / 1000);
  }
}
