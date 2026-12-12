import { session } from '../auth/session';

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
 * Sends a JSON request to `/api{path}` with the stored bearer token.
 * A 401 on an authenticated request clears the session, which logs the user out.
 * Never retries on its own: booking and cancelling only happen when the user clicks.
 */
export async function apiRequest<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const token = session.getToken();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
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
    if (response.status === 401 && token) session.clear();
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
