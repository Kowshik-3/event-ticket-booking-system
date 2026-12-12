import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from '../api/client';
import type { User } from '../api/types';
import { AppRoutes } from '../App';
import { admin, customer, makeEvent, renderWithProviders } from '../test/utils';
import { RECHECK_INTERVAL_MS } from './AuthContext';
import { session } from './session';

/**
 * TB-14: the browser follows the server's view of the session: start-up and re-checks via
 * /api/auth/me, clear messages when a session ends, role changes, and other tabs.
 * Real API client, stubbed fetch.
 */

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A tiny fake API: /auth/me answers with `me()`, the rest with harmless data. */
function stubApi(me: () => Response) {
  const fetchMock = vi.fn((url: string) => {
    if (url.endsWith('/auth/me')) return Promise.resolve(me());
    if (url.includes('/events')) return Promise.resolve(json(200, [makeEvent({ id: 1, name: 'Monsoon Jazz Evening' })]));
    if (url.endsWith('/bookings/me')) return Promise.resolve(json(200, []));
    return Promise.resolve(json(404, { error: 'not found' }));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
const meCalls = (fetchMock: ReturnType<typeof stubApi>) => fetchMock.mock.calls.filter(([url]) => url.endsWith('/auth/me')).length;
const meIs = (user: User) => () => json(200, { user, csrfToken: 'csrf' });
const SESSION_ENDED = 'Your session has ended: it expired or was signed out on the server. Please log in again.';

/** What another tab writing localStorage looks like to this one. */
function otherTabWrites(value: string | null) {
  const oldValue = localStorage.getItem('ticketbooth.session');
  if (value === null) localStorage.removeItem('ticketbooth.session');
  else localStorage.setItem('ticketbooth.session', value);
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: 'ticketbooth.session', oldValue, newValue: value }));
  });
}

afterEach(() => vi.unstubAllGlobals());

describe('start-up check', () => {
  it('an expired or revoked session (401 from /me): logged out, sent to log in, told why', async () => {
    stubApi(() => json(401, { error: 'Your session has expired. Please log in again.' }));
    renderWithProviders(<AppRoutes />, { route: '/bookings', user: customer });

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByText(SESSION_ENDED)).toHaveAttribute('role', 'status');
    expect(session.get()).toBeNull();
  });

  it('admin rights removed since last visit: the role is refreshed and the admin page refused with a note', async () => {
    stubApi(meIs({ ...admin, role: 'user' }));
    renderWithProviders(<AppRoutes />, { route: '/admin', user: admin });

    expect(await screen.findByText('That page is for admins only. Your account does not have admin access.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /What's on next/ })).toBeInTheDocument();
    expect(session.get()?.user.role).toBe('user');
    expect(screen.queryByRole('link', { name: /Manage events/i })).not.toBeInTheDocument();
  });

  it('a name change is picked up; offline keeps the remembered user', async () => {
    stubApi(meIs({ ...customer, name: 'Asha R. Rao' }));
    const first = renderWithProviders(<AppRoutes />, { route: '/', user: customer });
    await waitFor(() => expect(session.get()?.user.name).toBe('Asha R. Rao'));
    first.unmount();

    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    renderWithProviders(<AppRoutes />, { route: '/', user: customer });
    expect(await screen.findByRole('heading', { name: /What's on next/ })).toBeInTheDocument();
    expect(session.get()?.user.id).toBe(customer.id);
  });
});

describe('during use', () => {
  it('a 401 on any request ends the session with the "session ended" message', async () => {
    session.set({ user: customer });
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(json(401, { error: 'Authentication required' }))));
    await expect(apiRequest('GET', '/bookings/me')).rejects.toMatchObject({ status: 401 });
    expect(session.get()).toBeNull();
    expect(session.notice()).toBe('expired');
  });

  it('logging out on purpose shows no "session ended" message', () => {
    session.set({ user: customer });
    session.clear();
    expect(session.notice()).toBeNull();
  });

  it('a 403 while signed in re-checks the role with the server', async () => {
    const fetchMock = stubApi(meIs({ ...admin, role: 'user' }));
    renderWithProviders(<AppRoutes />, { route: '/', user: admin });
    await waitFor(() => expect(meCalls(fetchMock)).toBe(1));
    session.set({ user: admin }); // pretend the page still thinks "admin"

    vi.mocked(fetch).mockImplementationOnce(() => Promise.resolve(json(403, { error: 'Only admins can do that' })));
    await expect(apiRequest('POST', '/events/1/add-seats', { seats: 5 })).rejects.toMatchObject({ status: 403 });
    await waitFor(() => expect(meCalls(fetchMock)).toBe(2));
    await waitFor(() => expect(session.get()?.user.role).toBe('user'));
  });

  it('coming back to the tab re-checks, at most every 30 seconds', async () => {
    const fetchMock = stubApi(meIs(customer));
    renderWithProviders(<AppRoutes />, { route: '/', user: customer });
    await waitFor(() => expect(meCalls(fetchMock)).toBe(1));
    const visible = () => act(() => document.dispatchEvent(new Event('visibilitychange')));

    visible();
    expect(meCalls(fetchMock)).toBe(1); // too soon
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + RECHECK_INTERVAL_MS + 1);
    visible();
    await waitFor(() => expect(meCalls(fetchMock)).toBe(2));
    clock.mockRestore();
  });
});

describe('other tabs', () => {
  it('logging out in another tab logs this one out and says so', async () => {
    stubApi(meIs(customer));
    renderWithProviders(<AppRoutes />, { route: '/bookings', user: customer });
    await screen.findByRole('heading', { name: 'My bookings' });

    otherTabWrites(null);
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByText('You were logged out in another tab.')).toHaveAttribute('role', 'status');
  });

  it('logging in in another tab signs this one in (the login page moves on)', async () => {
    stubApi(meIs(customer));
    renderWithProviders(<AppRoutes />, { route: '/login' });
    await screen.findByRole('heading', { name: 'Log in' });

    otherTabWrites(JSON.stringify({ user: customer }));
    expect(await screen.findByRole('heading', { name: /What's on next, Asha/ })).toBeInTheDocument();
  });

  it('switching to an admin account in another tab is followed here', async () => {
    stubApi(meIs(customer));
    renderWithProviders(<AppRoutes />, { route: '/', user: customer });
    await screen.findByRole('heading', { name: /What's on next, Asha/ });

    otherTabWrites(JSON.stringify({ user: admin }));
    expect(await screen.findByRole('heading', { name: /What's on next, Box/ })).toBeInTheDocument();
  });

  it('other keys and a corrupt value from another tab are handled safely', async () => {
    stubApi(meIs(customer));
    renderWithProviders(<AppRoutes />, { route: '/', user: customer });
    await screen.findByRole('heading', { name: /What's on next/ });
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'something-else', newValue: 'x' })));
    expect(session.get()?.user.id).toBe(customer.id);

    otherTabWrites('{not json');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('never stores a token in localStorage, only the profile', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) =>
        Promise.resolve(url.endsWith('/auth/login') ? json(200, { user: customer, csrfToken: 'csrf' }) : json(200, [])),
      ),
    );
    renderWithProviders(<AppRoutes />, { route: '/login' });
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'not-a-real-pw');
    await user.click(screen.getByRole('button', { name: 'Log in' }));
    await screen.findByRole('heading', { name: /What's on next/ });
    expect(Object.keys(localStorage).length === 0 ? [] : [localStorage.getItem('ticketbooth.session')]).toEqual([JSON.stringify({ user: customer })]);
  });
});
