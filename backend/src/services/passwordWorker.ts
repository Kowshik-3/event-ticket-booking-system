/**
 * Worker thread for bcrypt. bcryptjs is pure JavaScript: on the main thread a hash at
 * cost 10 blocks every other request for ~100 ms, even through its "async" API (which
 * only yields every ~100 ms). Here it blocks nobody. Started by passwordHasher.ts.
 *
 * Kept to erasable TypeScript only, so Node can run this file directly in development.
 */
import { parentPort } from 'node:worker_threads';
import bcrypt from 'bcryptjs';

type Job =
  | { id: number; op: 'hash'; password: string; rounds: number }
  | { id: number; op: 'compare'; password: string; hash: string };

parentPort!.on('message', (job: Job) => {
  try {
    const result = job.op === 'hash' ? bcrypt.hashSync(job.password, job.rounds) : bcrypt.compareSync(job.password, job.hash);
    parentPort!.postMessage({ id: job.id, result });
  } catch (error) {
    parentPort!.postMessage({ id: job.id, error: error instanceof Error ? error.message : String(error) });
  }
});
