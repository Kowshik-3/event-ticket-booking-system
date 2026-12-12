import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  apiRequest,
  errorMessage,
  errorReference,
  GENERIC_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  SERVER_ERROR_MESSAGE,
  TIMEOUT_MESSAGE,
  UNAVAILABLE_MESSAGE,
} from './client';
import { api } from './endpoints';

/** TB-05: every failure becomes an ApiError with a message that is safe to show. */

const REQUEST_ID = '6f1c2a9b-1111-4222-8333-944455556666';

function respond(status: number, body: string | null, contentType?: string, headers: Record<string, string> = {}) {
  const all: Record<string, string> = { 'X-Request-Id': REQUEST_ID, ...headers };
  if (contentType) all['Content-Type'] = contentType;
  return new Response(body, { status, headers: all });
}
const json = (status: number, body: unknown) => respond(status, JSON.stringify(body), 'application/json; charset=utf-8');

function stubFetch(impl: (url: string, init: RequestInit) => Promise<Response>) {
  const fetchMock = vi.fn(impl);
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError);
    return error as ApiError;
  }
  throw new Error('expected the request to fail');
}

describe('API client failures (TB-05)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('backend unreachable (fetch fails): friendly message, retryable, outcome unknown', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const error = await failure(apiRequest('GET', '/events'));
    expect(error).toMatchObject({ status: 0, kind: 'network', message: NETWORK_ERROR_MESSAGE });
    expect(error.retryable).toBe(true);
    expect(error.outcomeUnknown).toBe(true);
    expect(error.message).not.toMatch(/fetch|TypeError|API/);
  });

  it('no answer in time: aborts and reports a timeout instead of spinning forever', async () => {
    stubFetch((_url, init) => new Promise((_resolve, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))));
    const error = await failure(apiRequest('GET', '/events', undefined, { timeoutMs: 20 }));
    expect(error).toMatchObject({ kind: 'timeout', message: TIMEOUT_MESSAGE });
    expect(error.outcomeUnknown).toBe(true);
  });

  it.each([
    [502, '<html><body><h1>502 Bad Gateway</h1>nginx/1.25</body></html>', 'text/html'],
    [503, '<html>Service Unavailable</html>', 'text/html'],
    [504, '<html>Gateway Time-out</html>', 'text/html'],
    [500, null, undefined], // the Vite dev proxy when the API is down
    [503, JSON.stringify({ status: 'error' }), 'application/json'],
  ])('%i from a proxy or a down API: "temporarily unavailable", no raw page', async (status, body, type) => {
    stubFetch(() => Promise.resolve(respond(status, body, type)));
    const error = await failure(apiRequest('GET', '/events'));
    expect(error).toMatchObject({ status, kind: 'unavailable', message: UNAVAILABLE_MESSAGE });
    expect(error.message).not.toMatch(/nginx|Bad Gateway|html|50\d/i);
  });

  it('an API 500: generic message with a support reference, never the server text', async () => {
    stubFetch(() => Promise.resolve(json(500, { error: 'SqliteError: SQLITE_BUSY: database is locked', requestId: REQUEST_ID })));
    const error = await failure(apiRequest('POST', '/events/1/book', { tickets: 1 }));
    expect(error).toMatchObject({ kind: 'server', message: SERVER_ERROR_MESSAGE, requestId: REQUEST_ID });
    expect(error.message).not.toMatch(/sqlite|locked/i);
    expect(errorReference(error)).toBe('6f1c2a9b');
  });

  it('API refusals (4xx) keep their user-facing message and field details', async () => {
    stubFetch(() =>
      Promise.resolve(json(409, { error: 'Only 2 seats left for this event', details: [{ field: 'tickets', message: 'at most 2' }, { bogus: 1 }] })),
    );
    const error = await failure(apiRequest('POST', '/events/1/book', { tickets: 5 }));
    expect(error).toMatchObject({ status: 409, kind: 'client', message: 'Only 2 seats left for this event' });
    expect(error.details).toEqual([{ field: 'tickets', message: 'at most 2' }]);
    expect(error.retryable).toBe(false);
    expect(error.outcomeUnknown).toBe(false);
    expect(errorReference(error)).toBeUndefined(); // no reference for ordinary refusals
  });

  it('a 4xx that isn\'t the API\'s JSON (e.g. a proxy\'s 413 page) gets a generic message', async () => {
    stubFetch(() => Promise.resolve(respond(413, '<html>413 Request Entity Too Large</html>', 'text/html')));
    const error = await failure(apiRequest('POST', '/events', {}));
    expect(error).toMatchObject({ status: 413, message: GENERIC_ERROR_MESSAGE });
  });

  it('a 4xx JSON without a usable message gets the generic one', async () => {
    stubFetch(() => Promise.resolve(json(400, { error: { nested: true } })));
    expect((await failure(apiRequest('GET', '/events'))).message).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('a success status with an HTML page instead of JSON (misrouted /api) counts as unavailable', async () => {
    stubFetch(() => Promise.resolve(respond(200, '<!doctype html><div id="root"></div>', 'text/html')));
    expect(await failure(apiRequest('GET', '/events'))).toMatchObject({ kind: 'unavailable', message: UNAVAILABLE_MESSAGE });
  });

  it('a connection that drops while the body arrives is a network error', async () => {
    const broken = new Response(new ReadableStream({ start: (c) => c.error(new Error('socket hang up')) }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
    stubFetch(() => Promise.resolve(broken));
    expect(await failure(apiRequest('GET', '/events'))).toMatchObject({ kind: 'network', message: NETWORK_ERROR_MESSAGE });
  });

  it('successful requests are unchanged: JSON in, JSON out; 204 is undefined', async () => {
    stubFetch(() => Promise.resolve(json(200, [{ id: 1 }])));
    await expect(apiRequest('GET', '/events')).resolves.toEqual([{ id: 1 }]);
    stubFetch(() => Promise.resolve(new Response(null, { status: 204 })));
    await expect(apiRequest('DELETE', '/events/1')).resolves.toBeUndefined();
  });

  it('errorMessage never shows the raw text of unexpected errors', () => {
    expect(errorMessage(new TypeError("Cannot read properties of undefined (reading 'map')"), 'Fallback.')).toBe('Fallback.');
    expect(errorMessage('boom')).toBe(GENERIC_ERROR_MESSAGE);
    expect(errorMessage(new ApiError(409, 'This event is sold out'))).toBe('This event is sold out');
  });

  it('bookEvent sends its Idempotency-Key, so a retry can\'t book twice', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(json(201, { id: 9 })));
    await api.bookEvent(7, 2, 'key-for-this-attempt');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/api/events/7/book');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('key-for-this-attempt');
    expect(init.body).toBe(JSON.stringify({ tickets: 2 }));
  });

  it('a 409 for the per-customer limit carries its numbers; malformed numbers are ignored', async () => {
    const body = { error: 'You already have 8 tickets for this event.', limit: { perCustomerPerEvent: 10, alreadyBooked: 8, remaining: 2 } };
    stubFetch(() => Promise.resolve(json(409, body)));
    const err = await api.bookEvent(7, 4).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).customerLimit).toEqual({ perCustomerPerEvent: 10, alreadyBooked: 8, remaining: 2 });

    stubFetch(() => Promise.resolve(json(409, { error: 'Sold out', limit: { perCustomerPerEvent: '10', alreadyBooked: -1, remaining: 2 } })));
    expect(((await api.bookEvent(7, 4).catch((e: unknown) => e)) as ApiError).customerLimit).toBeUndefined();
  });

  it('bookEvent reports whether the server replayed an earlier booking (Idempotent-Replayed)', async () => {
    stubFetch(() => Promise.resolve(json(201, { id: 9 })));
    expect(await api.bookEvent(7, 2, 'first-attempt-key')).toEqual({ booking: { id: 9 }, replayed: false });

    stubFetch(() => Promise.resolve(respond(200, JSON.stringify({ id: 9 }), 'application/json', { 'Idempotent-Replayed': 'true' })));
    expect(await api.bookEvent(7, 2, 'first-attempt-key')).toEqual({ booking: { id: 9 }, replayed: true });
  });
});
