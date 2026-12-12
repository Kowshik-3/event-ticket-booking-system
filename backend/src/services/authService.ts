import jwt from 'jsonwebtoken';
import { isUniqueViolation } from '../db/connection';
import type { Clock } from '../domain/clock';
import type { User } from '../domain/types';
import type { UserRepository } from '../repositories/userRepository';
import { conflict, unauthorized } from '../http/errors';
import { passwordHasher as defaultHasher, type PasswordHasher } from './passwordHasher';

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
  /** Compared against when an email is unknown, so both failure paths take similar time. Made on first use. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly clock: Clock,
    private readonly settings: AuthSettings,
    private readonly hasher: PasswordHasher = defaultHasher,
  ) {}

  /** Always creates a customer: there is no way to become an admin through the API. */
  async register(input: RegisterInput): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase();
    if (this.users.findByEmail(email)) {
      throw conflict('That email is already registered');
    }

    const passwordHash = await this.hasher.hash(input.password, this.settings.bcryptRounds);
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
  async login(input: LoginInput): Promise<AuthResult> {
    const user = this.users.findByEmail(input.email.trim().toLowerCase());
    const passwordMatches = await this.hasher.compare(input.password, user?.passwordHash ?? (await this.getDummyHash()));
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

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash('not-a-real-password', this.settings.bcryptRounds);
    return this.dummyHash;
  }

  private nowInSeconds(): number {
    return Math.floor(this.clock.now().getTime() / 1000);
  }
}
