import type { RequestHandler } from 'express';
import type { DB } from '../db/connection';
import type { ErrorLogger } from './errors';

/**
 * GET /api/health: 200 only when the database answers a real query.
 * Reads one row from the events table, so a closed connection, a missing or corrupt
 * file or a missing schema all report 503. The response never includes error details.
 */
export function healthCheck(db: DB, logger: ErrorLogger): RequestHandler {
  return (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      db.prepare('SELECT 1 FROM events LIMIT 1').get();
      res.json({ status: 'ok', database: 'ok' });
    } catch (error) {
      logger.error('Health check failed: database unreachable', { requestId: req.id }, error);
      res.status(503).json({ status: 'error', database: 'unreachable' });
    }
  };
}
