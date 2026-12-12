import type { Clock } from '../domain/clock';
import { HttpError } from './errors';

/** At most `max` hits per `windowMs` for one key. */
export interface RateLimitRule {
  max: number;
  windowMs: number;
}

export interface AuthRateLimits {
  /** Failed logins for one email from one IP address: stops password guessing on an account. */
  loginPerAccount: RateLimitRule;
  /** Failed logins from one IP address, any email: stops spraying many accounts. */
  loginPerIp: RateLimitRule;
  /** Registration attempts from one IP address: stops mass account creation. */
  registerPerIp: RateLimitRule;
}

const MINUTE = 60 * 1000;

/**
 * Generous enough that a person who mistypes a password a few times, or a household or
 * office sharing one IP address, never notices; tight enough to make guessing useless.
 * Only failed logins count, and a successful login clears that account's failures.
 */
export const DEFAULT_AUTH_RATE_LIMITS: AuthRateLimits = {
  loginPerAccount: { max: 5, windowMs: 15 * MINUTE },
  loginPerIp: { max: 30, windowMs: 15 * MINUTE },
  registerPerIp: { max: 20, windowMs: 60 * MINUTE },
};

interface Window {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window counters kept in memory. Fine for Ticketbooth's single API process
 * (SQLite already requires that); counters reset when the server restarts.
 * Memory is bounded: expired windows are pruned, and the oldest are dropped past `maxKeys`.
 */
export class RateLimiter {
  private readonly windows = new Map<string, Window>();

  constructor(
    private readonly rule: RateLimitRule,
    private readonly clock: Clock,
    private readonly maxKeys = 10_000,
  ) {}

  /** Seconds until `key` may try again, or 0 if it is under the limit. Doesn't count a hit. */
  retryAfter(key: string): number {
    const window = this.current(key);
    if (!window || window.count < this.rule.max) return 0;
    return Math.max(1, Math.ceil((window.resetAt - this.now()) / 1000));
  }

  hit(key: string): void {
    const window = this.current(key);
    if (window) {
      window.count += 1;
      return;
    }
    if (this.windows.size >= this.maxKeys) this.prune();
    this.windows.set(key, { count: 1, resetAt: this.now() + this.rule.windowMs });
  }

  /** Takes back one hit, e.g. for an attempt that turned out to be legitimate. */
  undo(key: string): void {
    const window = this.current(key);
    if (!window) return;
    window.count -= 1;
    if (window.count <= 0) this.windows.delete(key);
  }

  reset(key: string): void {
    this.windows.delete(key);
  }

  get size(): number {
    return this.windows.size;
  }

  private current(key: string): Window | undefined {
    const window = this.windows.get(key);
    if (window && window.resetAt <= this.now()) {
      this.windows.delete(key);
      return undefined;
    }
    return window;
  }

  private prune(): void {
    const now = this.now();
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
    // Still full (a flood of distinct keys): drop the oldest. Map keeps insertion order.
    for (const key of this.windows.keys()) {
      if (this.windows.size < this.maxKeys) break;
      this.windows.delete(key);
    }
  }

  private now(): number {
    return this.clock.now().getTime();
  }
}

/** 429 with a human-readable wait, e.g. "Try again in 12 minutes." */
export function tooManyRequests(what: string, retryAfterSeconds: number): HttpError {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  const wait = retryAfterSeconds < 60 ? 'in a minute' : `in ${minutes} minute${minutes === 1 ? '' : 's'}`;
  return new HttpError(429, `${what} Please wait and try again ${wait}.`, undefined, { retryAfterSeconds });
}
