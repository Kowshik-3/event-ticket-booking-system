import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { afterAll, describe, expect, it } from 'vitest';
import { PasswordHasher } from '../src/services/passwordHasher';

/** Runs `work` while a 5 ms timer ticks; returns the longest gap between ticks (an event-loop stall). */
async function longestStall(work: () => Promise<unknown>): Promise<number> {
  let last = performance.now();
  let longest = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
  }, 5);
  try {
    await work();
  } finally {
    clearInterval(timer);
  }
  return Math.max(longest, performance.now() - last);
}

describe('PasswordHasher (bcrypt off the main thread, TB-04)', () => {
  const hasher = new PasswordHasher(2);
  afterAll(() => hasher.close());

  it('hashes and verifies passwords', async () => {
    const hash = await hasher.hash('correct-horse', 4);
    expect(hash).toMatch(/^\$2[aby]\$04\$/);
    expect(await hasher.compare('correct-horse', hash)).toBe(true);
    expect(await hasher.compare('wrong', hash)).toBe(false);
  });

  it('verifies hashes made before this change (existing users keep working)', async () => {
    const legacy = bcrypt.hashSync('admin-password', 10);
    expect(await hasher.compare('admin-password', legacy)).toBe(true);
    expect(bcrypt.compareSync('pw', await hasher.hash('pw', 4))).toBe(true);
  });

  it('runs many checks at once', async () => {
    const hash = await hasher.hash('pw', 4);
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => hasher.compare(i % 2 ? 'pw' : 'no', hash)));
    expect(results).toEqual(Array.from({ length: 10 }, (_, i) => i % 2 === 1));
  });

  it('does not block the event loop, unlike bcrypt on the main thread', async () => {
    await hasher.hash('warm-up', 4);

    const inWorker = await longestStall(() => hasher.hash('correct-horse', 11));
    const onMainThread = await longestStall(async () => bcrypt.hashSync('correct-horse', 11));

    expect(onMainThread).toBeGreaterThan(100); // the whole hash: everything else waits
    expect(inWorker).toBeLessThan(60); // other requests keep being served
  });

  it('reports bad input as an error instead of crashing', async () => {
    await expect(hasher.compare('pw', 'not-a-bcrypt-hash')).resolves.toBe(false);
    await expect(hasher.compare('pw', undefined as unknown as string)).rejects.toThrow('Password hashing failed');
    expect(await hasher.compare('pw', await hasher.hash('pw', 4))).toBe(true);
  });

  it('starts fresh workers after close', async () => {
    await hasher.close();
    expect(await hasher.compare('pw', await hasher.hash('pw', 4))).toBe(true);
  });

  it('loads on Node versions that cannot run TypeScript (Node 20, early 22)', () => {
    const worker = fileURLToPath(new URL('../src/services/passwordWorker.js', import.meta.url));
    // On Node 22.6+ this flag turns TypeScript support off, imitating Node 20; on Node 20 it isn't needed.
    const flags = process.allowedNodeEnvironmentFlags.has('--no-experimental-strip-types') ? ['--no-experimental-strip-types'] : [];
    const script = `
      const { Worker } = require('node:worker_threads');
      const w = new Worker(process.argv[1]);
      w.on('error', (e) => { console.log('error: ' + e.message); process.exit(1); });
      w.on('message', (m) => { console.log(m.result.slice(0, 7)); process.exit(0); });
      w.postMessage({ id: 1, op: 'hash', password: 'pw', rounds: 4 });`;
    const out = execFileSync(process.execPath, [...flags, '-e', script, worker], { encoding: 'utf8' });
    expect(out.trim()).toBe('$2b$04$');
  });
});
