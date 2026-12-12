import { randomBytes, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { isUniqueViolation } from '../db/connection';
import type { Clock } from '../domain/clock';
import type { User } from '../domain/types';
import type { RevokedTokenRepository } from '../repositories/revokedTokenRepository';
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

/** What a valid token says about its session. */
export interface SessionClaims {
  userId: number;
  /** Unique token id: what logout revokes. */
  jti: string;
  /** The CSRF token bound to this session: cookie-authenticated writes must echo it in X-CSRF-Token. */
  csrf: string;
  /** Expiry, Unix seconds. */
  exp: number;
}

export interface AuthResult {
  token: string;
  user: User;
  session: SessionClaims;
}

const INVALID_CREDENTIALS = 'Invalid email or password';
const INVALID_SESSION = 'Your session is invalid or has expired';

/** Registration, login and token handling. */
/** Field detail for a taken email, so forms can show it under the email field. */
const EMAIL_TAKEN = { field: 'email', message: 'is already registered' };

export class AuthService {
  /** Compared against when an email is unknown, so both failure paths take similar time. Made on first use. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly clock: Clock,
    private readonly settings: AuthSettings,
    private readonly revoked: RevokedTokenRepository,
    private readonly hasher: PasswordHasher = defaultHasher,
  ) {}

  /** Always creates a customer: there is no way to become an admin through the API. */
  async register(input: RegisterInput): Promise<AuthResult> {
    const email = input.email.trim().toLowerCase();
    if (this.users.findByEmail(email)) {
      throw conflict('That email is already registered', [EMAIL_TAKEN]);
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
      return { ...this.issueToken(user), user };
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict('That email is already registered', [EMAIL_TAKEN]);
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
    return { ...this.issueToken(user), user };
  }

  /**
   * Signed token: `sub` = user id, `role` claim, a unique `jti` (so this one session can be
   * revoked), a random `csrf` value, and the expiry from settings.
   */
  issueToken(user: User): { token: string; session: SessionClaims } {
    const jti = randomUUID();
    const csrf = randomBytes(32).toString('base64url');
    const token = jwt.sign(
      { role: user.role, csrf, iat: this.nowInSeconds() },
      this.settings.jwtSecret,
      {
        subject: String(user.id),
        expiresIn: this.settings.jwtExpiresIn as jwt.SignOptions['expiresIn'],
        algorithm: 'HS256',
        jwtid: jti,
      },
    );
    const exp = (jwt.decode(token) as jwt.JwtPayload).exp!;
    return { token, session: { userId: user.id, jti, csrf, exp } };
  }

  /**
   * The session of a valid, unrevoked token, or throws 401. Tokens without a jti or csrf
   * claim (issued before logout could revoke them) are refused too.
   */
  verifyToken(token: string): SessionClaims {
    let claims: SessionClaims;
    try {
      const payload = jwt.verify(token, this.settings.jwtSecret, {
        algorithms: ['HS256'],
        clockTimestamp: this.nowInSeconds(),
      });
      if (typeof payload !== 'object') throw new Error('bad payload');
      const userId = Number(payload.sub);
      if (!Number.isInteger(userId) || userId <= 0) throw new Error('bad subject');
      if (typeof payload.jti !== 'string' || !payload.jti) throw new Error('no jti');
      if (typeof payload.csrf !== 'string' || !payload.csrf) throw new Error('no csrf');
      if (typeof payload.exp !== 'number') throw new Error('no exp');
      claims = { userId, jti: payload.jti, csrf: payload.csrf, exp: payload.exp };
    } catch {
      throw unauthorized(INVALID_SESSION);
    }
    if (this.revoked.isRevoked(claims.jti)) throw unauthorized(INVALID_SESSION);
    return claims;
  }

  /** Re-loads the user on every request, so deleted accounts and role changes apply at once. */
  authenticate(token: string): { user: User; session: SessionClaims } {
    const session = this.verifyToken(token);
    const user = this.users.findById(session.userId);
    if (!user) throw unauthorized(INVALID_SESSION);
    return { user, session };
  }

  /** Ends one session on the server: its token is refused from now on, even before it expires. */
  logout(session: SessionClaims): void {
    this.revoked.revoke(session.jti, session.exp);
    this.revoked.pruneExpired(this.nowInSeconds());
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash('not-a-real-password', this.settings.bcryptRounds);
    return this.dummyHash;
  }

  private nowInSeconds(): number {
    return Math.floor(this.clock.now().getTime() / 1000);
  }
}
