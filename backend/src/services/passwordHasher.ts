import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';

declare const __TICKETBOOTH_BUILD_ENV__: string | undefined;
const built = typeof __TICKETBOOTH_BUILD_ENV__ === 'string';

/**
 * The worker is plain JavaScript (see passwordWorker.js), so it runs on every supported
 * Node version. The compiled server is bundled into dist/server.js, with the worker at
 * dist/services/passwordWorker.js; in development both live in src/services/.
 */
const WORKER_URL = built
  ? new URL('./services/passwordWorker.js', import.meta.url)
  : new URL('./passwordWorker.js', import.meta.url);

type Job =
  | { op: 'hash'; password: string; rounds: number }
  | { op: 'compare'; password: string; hash: string };

interface Pending {
  resolve(value: string | boolean): void;
  reject(error: Error): void;
}

interface Slot {
  worker: Worker;
  pending: Map<number, Pending>;
}

/**
 * bcrypt on a small pool of worker threads, so password checks never stall the event
 * loop (and with it every other request). Workers start on first use, don't keep the
 * process alive, and are replaced if one crashes; its in-flight jobs fail with an error.
 */
export class PasswordHasher {
  private readonly slots: (Slot | undefined)[];
  private next = 0;
  private nextId = 1;

  constructor(size = Math.max(1, Math.min(2, availableParallelism() - 1))) {
    this.slots = new Array<Slot | undefined>(size).fill(undefined);
  }

  hash(password: string, rounds: number): Promise<string> {
    return this.run({ op: 'hash', password, rounds }) as Promise<string>;
  }

  compare(password: string, hash: string): Promise<boolean> {
    return this.run({ op: 'compare', password, hash }) as Promise<boolean>;
  }

  /** Stops the workers (they're restarted if used again). */
  async close(): Promise<void> {
    const workers = this.slots.filter((s): s is Slot => s !== undefined).map((s) => s.worker);
    this.slots.fill(undefined);
    await Promise.all(workers.map((w) => w.terminate()));
  }

  private run(job: Job): Promise<string | boolean> {
    const index = this.next;
    this.next = (this.next + 1) % this.slots.length;
    const slot = this.slots[index] ?? this.start(index);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      slot.pending.set(id, { resolve, reject });
      slot.worker.postMessage({ id, ...job });
    });
  }

  private start(index: number): Slot {
    const worker = new Worker(WORKER_URL);
    worker.unref();
    const slot: Slot = { worker, pending: new Map() };

    worker.on('message', (msg: { id: number; result?: string | boolean; error?: string }) => {
      const pending = slot.pending.get(msg.id);
      if (!pending) return;
      slot.pending.delete(msg.id);
      if (msg.error !== undefined) pending.reject(new Error(`Password hashing failed: ${msg.error}`));
      else pending.resolve(msg.result!);
    });

    const fail = (error: Error) => {
      if (this.slots[index] === slot) this.slots[index] = undefined;
      for (const pending of slot.pending.values()) pending.reject(error);
      slot.pending.clear();
    };
    worker.on('error', (error) => fail(new Error(`Password worker failed: ${error.message}`)));
    worker.on('exit', (code) => fail(new Error(`Password worker stopped (exit code ${code})`)));

    this.slots[index] = slot;
    return slot;
  }
}

/** Shared by every app in the process. */
export const passwordHasher = new PasswordHasher();
