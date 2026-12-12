import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../api/client';
import { AppRoutes } from '../App';
import { customer, renderWithProviders } from '../test/utils';
import { csrfToken, session } from './session';

/**
 * TB-17: the browser keeps no token where scripts can read it, sends the CSRF token on
 * changes, checks the session with the server on start-up and logs out on the server.
 * These tests use the real API client with a stubbed fetch.
 */

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

const json = (status: number, body: unknown) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function stubFetch(handler: Handler) {
  const fetchMock = vi.fn((url: string, init: RequestInit) => Promise.resolve(handler(url, init)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const headersOf = (init: RequestInit) => init.headers as Record<string, string>;

function clearCookies() {
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0]!.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
}

describe('browser session security (TB-17)', () => {
  beforeEach(() => clearCookies());
  afterEach(() => {
    vi.unstubAllGlobals();
    clearCookies();
  });

  describe('stored session', () => {
    it('keeps only the user profile, never a token', () => {
      session.set({ user: customer, token: 'should-not-be-kept' } as never);
      expect(JSON.parse(localStorage.getItem('ticketbooth.session')!)).toEqual({ user: customer });
    });

    it('removes a token saved by an older version and treats it as logged out', () => {
      localStorage.setItem('ticketbooth.session', JSON.stringify({ token: 'old.jwt.value', user: customer }));
      expect(session.get()).toBeNull();
      expect(localStorage.getItem('ticketbooth.session')).toBeNull();
    });

    it('reads the CSRF token from its cookie', () => {
      expect(csrfToken()).toBeNull();
      document.cookie = 'other=1; path=/';
      document.cookie = 'tb_csrf=abc-123_XYZ; path=/';
      expect(csrfToken()).toBe('abc-123_XYZ');
    });

    it('over HTTPS reads the __Host- CSRF cookie, preferring it to an unprefixed one a subdomain could plant', () => {
      const cookie = vi.spyOn(document, 'cookie', 'get');
      cookie.mockReturnValue('__Host-tb_csrf=real-token');
      expect(csrfToken()).toBe('real-token');
      cookie.mockReturnValue('tb_csrf=planted; __Host-tb_csrf=real-token');
      expect(csrfToken()).toBe('real-token');
      cookie.mockRestore();
    });
  });

  describe('API client', () => {
    it('never sends an Authorization header: the HttpOnly cookie authenticates', async () => {
      session.set({ user: customer });
      const fetchMock = stubFetch(() => json(200, []));
      await apiRequest('GET', '/events');

      const [url, init] = fetchMock.mock.calls[0]!;
      expect(url).toBe('/api/events');
      expect(init.credentials).toBe('same-origin');
      expect(headersOf(init).Authorization).toBeUndefined();
      expect(headersOf(init)['X-CSRF-Token']).toBeUndefined(); // reads don't need it
    });

    it('sends the CSRF token on every change', async () => {
      document.cookie = 'tb_csrf=token-from-cookie; path=/';
      const fetchMock = stubFetch(() => json(200, {}));

      await apiRequest('POST', '/events/1/book', { tickets: 1 });
      await apiRequest('PUT', '/events/1', { name: 'x' });
      await apiRequest('DELETE', '/events/1');

      for (const [, init] of fetchMock.mock.calls) {
        expect(headersOf(init)['X-CSRF-Token']).toBe('token-from-cookie');
      }
    });

    it('a 401 while signed in logs the user out', async () => {
      session.set({ user: customer });
      stubFetch(() => json(401, { error: 'Your session is invalid or has expired' }));
      await expect(apiRequest('GET', '/events')).rejects.toMatchObject({ status: 401 });
      expect(session.get()).toBeNull();
    });

    it('shows the server\'s CSRF message instead of failing silently', async () => {
      session.set({ user: customer });
      const message = 'Security check failed: this request is missing its CSRF token. Reload the page and try again.';
      stubFetch(() => json(403, { error: message }));
      await expect(apiRequest('POST', '/bookings/1/cancel')).rejects.toMatchObject({ status: 403, message });
      expect(session.get()).toEqual({ user: customer }); // a 403 doesn't log out
    });
  });

  describe('start-up check', () => {
    it('logs out a remembered user whose session the server no longer accepts', async () => {
      stubFetch((url) =>
        url === '/api/auth/me' ? json(401, { error: 'Your session is invalid or has expired' }) : json(200, []),
      );
      renderWithProviders(<AppRoutes />, { route: '/', user: customer });
      expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
      expect(session.get()).toBeNull();
    });

    it('keeps a valid session and picks up changes from the server', async () => {
      const renamed = { ...customer, name: 'Asha R.' };
      stubFetch((url) => (url === '/api/auth/me' ? json(200, { user: renamed, csrfToken: 'c' }) : json(200, [])));
      renderWithProviders(<AppRoutes />, { route: '/', user: customer });
      await waitFor(() => expect(session.get()).toEqual({ user: renamed }));
      expect(await screen.findByText('Asha R.')).toBeInTheDocument(); // the header shows the fresh name
    });

    it('stays signed in when the server can\'t be reached', async () => {
      const fetchMock = stubFetch((url) => {
        if (url === '/api/auth/me') throw new TypeError('Failed to fetch');
        return json(200, []);
      });
      renderWithProviders(<AppRoutes />, { route: '/', user: customer });
      await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.anything()));
      expect(session.get()).toEqual({ user: customer });
    });

    it('doesn\'t call the server when nobody is remembered', () => {
      const fetchMock = stubFetch(() => json(200, []));
      renderWithProviders(<AppRoutes />, { route: '/login' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    it('revokes the session on the server (with the CSRF token), then shows the login screen', async () => {
      const user = userEvent.setup();
      document.cookie = 'tb_csrf=logout-csrf; path=/';
      const fetchMock = stubFetch((url) => {
        if (url === '/api/auth/me') return json(200, { user: customer, csrfToken: 'logout-csrf' });
        if (url === '/api/auth/logout') return json(204, null);
        return json(200, []);
      });
      renderWithProviders(<AppRoutes />, { route: '/', user: customer });
      await screen.findByRole('heading', { name: /What's on next/ });

      await user.click(screen.getByRole('button', { name: 'Log out' }));

      expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
      const logoutCall = fetchMock.mock.calls.find(([url]) => url === '/api/auth/logout')!;
      expect(logoutCall[1].method).toBe('POST');
      expect(headersOf(logoutCall[1])['X-CSRF-Token']).toBe('logout-csrf');
      expect(session.get()).toBeNull();
    });

    it('still signs out of this browser if the server can\'t be reached', async () => {
      const user = userEvent.setup();
      stubFetch((url) => {
        if (url === '/api/auth/logout') throw new TypeError('Failed to fetch');
        if (url === '/api/auth/me') return json(200, { user: customer, csrfToken: 'c' });
        return json(200, []);
      });
      renderWithProviders(<AppRoutes />, { route: '/', user: customer });
      await screen.findByRole('heading', { name: /What's on next/ });

      await user.click(screen.getByRole('button', { name: 'Log out' }));

      expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
      expect(session.get()).toBeNull();
    });
  });
});
