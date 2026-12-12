import type { ErrorRequestHandler, RequestHandler } from 'express';

export interface FieldError {
  field: string;
  message: string;
}

/**
 * An error that maps directly to an HTTP response: `{ error, details?, ...extra }`.
 * `extra` carries machine-readable context, e.g. the booking counts that block a delete.
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: FieldError[],
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string, details?: FieldError[]) => new HttpError(400, message, details);
export const unauthorized = (message: string) => new HttpError(401, message);
export const forbidden = (message: string) => new HttpError(403, message);
export const notFound = (message: string) => new HttpError(404, message);
export const conflict = (message: string, details?: FieldError[], extra?: Record<string, unknown>) =>
  new HttpError(409, message, details, extra);

/** 400 built from field errors, e.g. "Invalid request - tickets: must be at least 1". */
export function validationError(details: FieldError[]): HttpError {
  const summary = details.map((d) => `${d.field}: ${d.message}`).join('; ');
  return badRequest(`Invalid request - ${summary}`, details);
}

export const notFoundHandler: RequestHandler = (req) => {
  throw notFound(`No route for ${req.method} ${req.path}`);
};

interface BodyParserError {
  type?: string;
  status?: number;
}

export interface ErrorLogger {
  error(...args: unknown[]): void;
}

/**
 * Last stop for every error. Known errors become their HTTP response; anything
 * else is logged on the server and the client only sees a generic message.
 */
export function errorHandler(logger: ErrorLogger = console): ErrorRequestHandler {
  return (error, req, res, _next) => {
    if (error instanceof HttpError) {
      if (typeof error.extra?.retryAfterSeconds === 'number') res.set('Retry-After', String(error.extra.retryAfterSeconds));
      res.status(error.status).json({
        ...error.extra,
        error: error.message,
        ...(error.details ? { details: error.details } : {}),
      });
      return;
    }

    const parserError = error as BodyParserError;
    if (parserError?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Request body is not valid JSON' });
      return;
    }
    if (parserError?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request body is too large' });
      return;
    }

    // Context is limited to the request id, method and path (no headers or body).
    const path = req.originalUrl.split('?')[0];
    logger.error('Unhandled error', { requestId: req.id, method: req.method, path }, error);
    // The request id lets support match a user's report to the server log entry.
    res.status(500).json(
      req.id ? { error: 'Something went wrong on our side', requestId: req.id } : { error: 'Something went wrong on our side' },
    );
  };
}
