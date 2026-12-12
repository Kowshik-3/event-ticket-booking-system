import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Set by `requestId`: the id echoed in the X-Request-Id response header and logs. */
      id?: string;
    }
  }
}

export const REQUEST_ID_HEADER = 'X-Request-Id';

/** Incoming ids are reused only when short and plain, so they can't inject into logs. */
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/**
 * Gives every request an id: the caller's (or a proxy's) X-Request-Id when it is safe,
 * otherwise a new UUID. The id is returned in the X-Request-Id response header.
 */
export const requestId: RequestHandler = (req, res, next) => {
  const incoming = req.get(REQUEST_ID_HEADER);
  req.id = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, req.id);
  next();
};

/**
 * One structured entry per finished request. It deliberately holds no headers, bodies
 * or query strings, so passwords, tokens and search text never reach the logs.
 */
export interface RequestLogEntry {
  time: string;
  level: 'info' | 'warn' | 'error';
  msg: 'request';
  requestId: string;
  method: string;
  /** Path only, without the query string. */
  path: string;
  status: number;
  durationMs: number;
  /** Id of the authenticated user, when there was one. */
  userId?: number;
}

export type RequestLogSink = (entry: RequestLogEntry) => void;

/** Writes each entry as one JSON line on stdout (easy to ship to any log collector). */
export const jsonLinesSink: RequestLogSink = (entry) => {
  process.stdout.write(`${JSON.stringify(entry)}\n`);
};

const HEALTH_PATH = '/api/health';

/**
 * Logs every request when the response finishes. Successful health checks are skipped,
 * because load balancers poll them constantly; failing ones are still logged.
 */
export function requestLogger(sink: RequestLogSink, now: () => number = () => performance.now()): RequestHandler {
  return (req, res, next) => {
    const started = now();
    res.on('finish', () => {
      const path = req.originalUrl.split('?')[0] ?? req.path;
      if (path === HEALTH_PATH && res.statusCode < 400) return;

      const status = res.statusCode;
      const entry: RequestLogEntry = {
        time: new Date().toISOString(),
        level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
        msg: 'request',
        requestId: req.id ?? '-',
        method: req.method,
        path,
        status,
        durationMs: Math.round((now() - started) * 10) / 10,
      };
      if (req.user) entry.userId = req.user.id;
      sink(entry);
    });
    next();
  };
}
