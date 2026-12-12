import { csrfToken, session } from '../auth/session';

export interface FieldError {
  field: string;
  message: string;
}

/** An error response from the API (or a network failure, with status 0). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details: FieldError[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Field messages keyed by field name, for showing under form inputs. */
  fieldErrors(): Record<string, string> {
    const map: Record<string, string> = {};
    for (const { field, message } of this.details) {
      if (!(field in map)) map[field] = message;
    }
    return map;
  }
}

export const NETWORK_ERROR_MESSAGE = 'Could not reach the server. Check that the API is running, then try again.';

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/**
 * Sends a JSON request to `/api{path}`. The browser attaches the HttpOnly session cookie by
 * itself; requests that change something also send the session's CSRF token, which the
 * server requires so that other sites can't act with the user's cookie.
 * A 401 while signed in clears the session, which logs the user out.
 * Never retries on its own: booking and cancelling only happen when the user clicks.
 */
export async function apiRequest<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const signedIn = session.get() !== null;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (method !== 'GET') {
    const csrf = csrfToken();
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, NETWORK_ERROR_MESSAGE);
  }

  if (response.status === 204) return undefined as T;

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const payload = (data ?? {}) as { error?: string; details?: FieldError[] };
    if (response.status === 401 && signedIn) session.clear();
    throw new ApiError(
      response.status,
      payload.error ?? `Request failed with status ${response.status}`,
      Array.isArray(payload.details) ? payload.details : [],
    );
  }
  return data as T;
}

/** A readable message for any thrown value. */
export function errorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
