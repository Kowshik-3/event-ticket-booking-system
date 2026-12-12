import { csrfToken, session } from '../auth/session';

export interface FieldError {
  field: string;
  message: string;
}

/**
 * What went wrong, from the user's point of view:
 * - `network`: the request never got an answer (offline, server down, connection dropped).
 * - `timeout`: no answer within REQUEST_TIMEOUT_MS.
 * - `unavailable`: something in front of the API answered instead (502/503/504, or an
 *   error page that isn't the API's JSON), so the API itself is down or restarting.
 * - `server`: the API hit an unexpected error (500).
 * - `client`: the API refused the request (4xx); its message is written for users.
 */
export type ApiErrorKind = 'network' | 'timeout' | 'unavailable' | 'server' | 'client';

export const NETWORK_ERROR_MESSAGE = "We couldn't reach Ticketbooth. Check your internet connection and try again.";
export const TIMEOUT_MESSAGE = 'Ticketbooth is taking too long to respond. Please try again in a moment.';
export const UNAVAILABLE_MESSAGE = 'Ticketbooth is temporarily unavailable. Please try again in a moment.';
export const SERVER_ERROR_MESSAGE = 'Something went wrong on our side. Please try again in a moment.';
export const GENERIC_ERROR_MESSAGE = "That didn't work. Please try again.";

/** Requests that get no answer in this time fail with a `timeout` error instead of spinning forever. */
export const REQUEST_TIMEOUT_MS = 20_000;

function kindForStatus(status: number): ApiErrorKind {
  if (status === 0) return 'network';
  if (status === 502 || status === 503 || status === 504) return 'unavailable';
  if (status >= 500) return 'server';
  return 'client';
}

/** An error from an API call. Its `message` is always fit to show to users. */
export class ApiError extends Error {
  readonly kind: ApiErrorKind;

  constructor(
    readonly status: number,
    message: string,
    readonly details: FieldError[] = [],
    options: { kind?: ApiErrorKind; requestId?: string; customerLimit?: CustomerLimit } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.kind = options.kind ?? kindForStatus(status);
    this.requestId = options.requestId;
    this.customerLimit = options.customerLimit;
  }

  /** On a 409 for the per-customer ticket limit: the customer's current numbers for the event. */
  readonly customerLimit: CustomerLimit | undefined;

  /** The server's id for this request (X-Request-Id), so support can find it in the logs. */
  readonly requestId: string | undefined;

  /** Field messages keyed by field name, for showing under form inputs. */
  fieldErrors(): Record<string, string> {
    const map: Record<string, string> = {};
    for (const { field, message } of this.details) {
      if (!(field in map)) map[field] = message;
    }
    return map;
  }

  /**
   * The API's field details mapped onto a form: one readable message per known field
   * ("price: must be at least 0" becomes "Price must be at least 0"), plus whether some
   * details belong to fields the form doesn't have (then show the overall message too).
   */
  fieldErrorsFor(labels: Record<string, string>): { fields: Record<string, string>; unmatched: boolean } {
    const fields: Record<string, string> = {};
    let unmatched = false;
    for (const { field, message } of this.details) {
      const label = labels[field];
      if (!label) {
        unmatched = true;
        continue;
      }
      if (field in fields) continue;
      fields[field] = /^[a-z]/.test(message) ? `${label} ${message}` : message;
    }
    return { fields, unmatched };
  }

  /** The problem is on the connection or server side, so trying again later may work. */
  get retryable(): boolean {
    return this.kind !== 'client';
  }

  /**
   * For a request that changes something: we can't tell whether the server did it.
   * The request may have arrived and been applied, with only the answer lost.
   */
  get outcomeUnknown(): boolean {
    return this.kind === 'network' || this.kind === 'timeout' || this.kind === 'unavailable' || this.kind === 'server';
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface RequestOptions {
  /** Extra headers, e.g. Idempotency-Key. */
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** Called with the successful response, e.g. to read a header. */
  onResponse?: (response: Response) => void;
}

interface ApiErrorBody {
  error?: unknown;
  details?: unknown;
  requestId?: unknown;
  limit?: unknown;
}

/** The per-customer limit numbers a booking 409 carries (`limit` in the API's body). */
export interface CustomerLimit {
  perCustomerPerEvent: number;
  alreadyBooked: number;
  remaining: number;
}

function parseCustomerLimit(value: unknown): CustomerLimit | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { perCustomerPerEvent, alreadyBooked, remaining } = value as Record<string, unknown>;
  const ok = [perCustomerPerEvent, alreadyBooked, remaining].every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0);
  return ok ? { perCustomerPerEvent, alreadyBooked, remaining } as CustomerLimit : undefined;
}

/**
 * Sends a JSON request to `/api{path}`. The browser attaches the HttpOnly session cookie by
 * itself; requests that change something also send the session's CSRF token, which the
 * server requires so that other sites can't act with the user's cookie.
 * A 401 while signed in clears the session, which logs the user out.
 *
 * Failures become an ApiError whose message is safe to show: the API's own messages for
 * refused requests (4xx), and friendly fixed messages for everything else. Raw status
 * codes, proxy error pages and server internals never reach the screen.
 *
 * Never retries on its own: booking and cancelling only happen when the user clicks.
 */
export async function apiRequest<T>(method: Method, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
  const signedIn = session.get() !== null;
  const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
  if (method !== 'GET') {
    const csrf = csrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, options.timeoutMs ?? REQUEST_TIMEOUT_MS);

  let response: Response;
  let data: unknown = null;
  let isJson = false;
  try {
    try {
      response = await fetch(`/api${path}`, {
        method,
        headers,
        credentials: 'same-origin',
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch {
      throw timedOut ? new ApiError(0, TIMEOUT_MESSAGE, [], { kind: 'timeout' }) : new ApiError(0, NETWORK_ERROR_MESSAGE);
    }

    if (response.status === 204) return undefined as T;

    isJson = (response.headers.get('content-type') ?? '').includes('application/json');
    if (isJson) {
      // Reading can fail (connection dropped: handled below as a network error);
      // parsing can fail (not really JSON: treated like any non-API answer).
      const text = await response.text();
      try {
        data = JSON.parse(text);
      } catch {
        isJson = false;
        data = null;
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // The body stopped arriving (dropped connection or the timeout above).
    throw timedOut ? new ApiError(0, TIMEOUT_MESSAGE, [], { kind: 'timeout' }) : new ApiError(0, NETWORK_ERROR_MESSAGE);
  } finally {
    clearTimeout(timer);
  }

  const requestId = response.headers.get('x-request-id') ?? undefined;

  if (!response.ok) {
    // The server no longer accepts this session (expired, revoked or logged out elsewhere).
    if (response.status === 401 && signedIn) session.clear('expired');
    // Refused although signed in: the role may have changed (e.g. admin rights removed).
    if (response.status === 403 && signedIn) session.requestRecheck();
    throw toApiError(response.status, isJson ? (data as ApiErrorBody) : null, requestId);
  }
  if (!isJson) {
    // A success status without the API's JSON (e.g. a proxy serving an HTML page for /api):
    // the API isn't really answering.
    throw new ApiError(response.status, UNAVAILABLE_MESSAGE, [], { kind: 'unavailable', requestId });
  }
  options.onResponse?.(response);
  return data as T;
}

function toApiError(status: number, body: ApiErrorBody | null, requestId: string | undefined): ApiError {
  const id = typeof body?.requestId === 'string' ? body.requestId : requestId;
  // Not the API's JSON: a proxy or load balancer answered, so the API is down or restarting.
  if (!body) {
    return status >= 500 || status === 0
      ? new ApiError(status, UNAVAILABLE_MESSAGE, [], { kind: 'unavailable', requestId: id })
      : new ApiError(status, GENERIC_ERROR_MESSAGE, [], { requestId: id });
  }

  const kind = kindForStatus(status);
  if (kind === 'unavailable') return new ApiError(status, UNAVAILABLE_MESSAGE, [], { kind, requestId: id });
  // The API's 500 text is already generic, but it's replaced anyway: nothing from a server
  // failure is shown except the reference id.
  if (kind === 'server') return new ApiError(status, SERVER_ERROR_MESSAGE, [], { kind, requestId: id });

  // 4xx: the API's messages are written for users ("Only 2 seats left for this event").
  const message = typeof body.error === 'string' && body.error.trim() ? body.error : GENERIC_ERROR_MESSAGE;
  const details = Array.isArray(body.details)
    ? (body.details as unknown[]).filter(
        (d): d is FieldError => typeof d === 'object' && d !== null && typeof (d as FieldError).field === 'string' && typeof (d as FieldError).message === 'string',
      )
    : [];
  return new ApiError(status, message, details, { kind, requestId: id, customerLimit: parseCustomerLimit(body.limit) });
}

/**
 * The message to show for a thrown value. Only ApiError messages are shown as they are;
 * anything else (a bug, a library error) gets the friendly `fallback`, never its raw text.
 */
export function errorMessage(error: unknown, fallback = GENERIC_ERROR_MESSAGE): string {
  if (error instanceof ApiError && error.message) return error.message;
  return fallback;
}

/** A short reference for support: the first block of the request id. */
export function errorReference(error: unknown): string | undefined {
  if (!(error instanceof ApiError) || !error.requestId || error.kind === 'client') return undefined;
  return error.requestId.split('-')[0];
}
