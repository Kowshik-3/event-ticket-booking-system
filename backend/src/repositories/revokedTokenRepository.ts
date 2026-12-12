import type { DB } from '../db/connection';

/** Logged-out tokens (by jti). A token listed here is refused even though its signature is valid. */
export class RevokedTokenRepository {
  constructor(private readonly db: DB) {}

  /** Revokes a token until `expiresAt` (Unix seconds), then forgets it: it's expired by then. */
  revoke(jti: string, expiresAt: number): void {
    this.db.prepare('INSERT OR IGNORE INTO revoked_tokens (jti, expires_at) VALUES (?, ?)').run(jti, expiresAt);
  }

  isRevoked(jti: string): boolean {
    return this.db.prepare('SELECT 1 FROM revoked_tokens WHERE jti = ?').get(jti) !== undefined;
  }

  /** Deletes entries for tokens that have expired by `nowSeconds`; returns how many. */
  pruneExpired(nowSeconds: number): number {
    return this.db.prepare('DELETE FROM revoked_tokens WHERE expires_at <= ?').run(nowSeconds).changes;
  }

  count(): number {
    return (this.db.prepare('SELECT COUNT(*) AS n FROM revoked_tokens').get() as { n: number }).n;
  }
}
