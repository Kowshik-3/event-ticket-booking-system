// @ts-check
/**
 * Worker thread for bcrypt. bcryptjs is pure JavaScript: on the main thread a hash at
 * cost 10 blocks every other request for ~100 ms, even through its "async" API (which
 * only yields every ~100 ms). Here it blocks nobody. Started by passwordHasher.ts.
 *
 * Plain JavaScript on purpose: worker threads load their file with Node's own loader,
 * and Node only runs TypeScript directly from 22.18 / 23.6, while we support Node 20.
 */
import { parentPort } from 'node:worker_threads';
import bcrypt from 'bcryptjs';

/**
 * @typedef {{ id: number; op: 'hash'; password: string; rounds: number }
 *   | { id: number; op: 'compare'; password: string; hash: string }} Job
 */

if (!parentPort) throw new Error('passwordWorker.js must be started as a worker thread');
const port = parentPort;

port.on('message', (/** @type {Job} */ job) => {
  try {
    const result = job.op === 'hash' ? bcrypt.hashSync(job.password, job.rounds) : bcrypt.compareSync(job.password, job.hash);
    port.postMessage({ id: job.id, result });
  } catch (error) {
    port.postMessage({ id: job.id, error: error instanceof Error ? error.message : String(error) });
  }
});
