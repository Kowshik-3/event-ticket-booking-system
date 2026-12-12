import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/endpoints';
import { AppRoutes } from '../App';
import { admin, customer, renderWithProviders } from '../test/utils';
import { session } from './session';

vi.mock('../api/endpoints', () => ({
  api: {
    listEvents: vi.fn(),
    searchEvents: vi.fn(),
  },
}));

describe('route guards', () => {
  beforeEach(() => {
    vi.mocked(api.listEvents).mockResolvedValue([]);
  });

  it('sends logged-out visitors to the login screen', async () => {
    renderWithProviders(<AppRoutes />, { route: '/bookings' });
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('redirects a customer away from /admin to the events dashboard (S5)', async () => {
    renderWithProviders(<AppRoutes />, { route: '/admin', user: customer });
    expect(await screen.findByRole('heading', { name: /What's on next, Asha\?/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Manage events' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Manage events' })).not.toBeInTheDocument();
  });

  it('lets an admin open /admin and shows the ADMIN tag', async () => {
    renderWithProviders(<AppRoutes />, { route: '/admin', user: admin });
    expect(await screen.findByRole('heading', { name: 'Manage events' })).toBeInTheDocument();
    expect(screen.getByText('ADMIN')).toBeInTheDocument();
  });

  it('logs out automatically when the session is cleared (e.g. after a 401)', async () => {
    renderWithProviders(<AppRoutes />, { route: '/', user: customer });
    await screen.findByRole('heading', { name: /What's on next/ });

    session.clear();

    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  it('shows a 404 page for unknown routes', () => {
    renderWithProviders(<AppRoutes />, { route: '/nope' });
    expect(screen.getByRole('heading', { name: "This seat doesn't exist." })).toBeInTheDocument();
  });
});
