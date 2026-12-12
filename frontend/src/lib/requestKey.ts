/**
 * A random key for one booking attempt (sent as Idempotency-Key). crypto.randomUUID only
 * exists on HTTPS and localhost, so plain-HTTP setups fall back to getRandomValues.
 */
export function newRequestKey(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
