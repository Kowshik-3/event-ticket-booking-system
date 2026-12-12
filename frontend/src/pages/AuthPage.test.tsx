import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { AppRoutes } from '../App';
import { session } from '../auth/session';
import { customer, deferred, renderWithProviders } from '../test/utils';

vi.mock('../api/endpoints', () => ({
  api: {
    login: vi.fn(),
    register: vi.fn(),
    listEvents: vi.fn(),
    searchEvents: vi.fn(),
  },
}));

describe('AuthPage', () => {
  beforeEach(() => {
    vi.mocked(api.listEvents).mockResolvedValue([]);
  });

  it('logs in, stores the session and opens the dashboard', async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockResolvedValue({ user: customer, csrfToken: 'csrf' });
    renderWithProviders(<AppRoutes />, { route: '/login' });

    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct-horse');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(api.login).toHaveBeenCalledWith({ email: 'asha@example.com', password: 'correct-horse' });
    expect(await screen.findByRole('heading', { name: /What's on next, Asha\?/ })).toBeInTheDocument();
    expect(session.get()).toEqual({ user: customer });
    // The token is never kept where page scripts could read it.
    expect(localStorage.getItem('ticketbooth.session')).not.toMatch(/token/i);
  });

  it('shows "One moment…" while sending', async () => {
    const user = userEvent.setup();
    const pending = deferred<{ user: typeof customer; csrfToken: string }>();
    vi.mocked(api.login).mockReturnValue(pending.promise);
    renderWithProviders(<AppRoutes />, { route: '/login' });

    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'x');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(screen.getByRole('button', { name: 'One moment…' })).toBeDisabled();
    pending.resolve({ user: customer, csrfToken: 'csrf' });
    await screen.findByRole('heading', { name: /What's on next/ });
  });

  it('shows the server error in an alert for wrong credentials', async () => {
    const user = userEvent.setup();
    vi.mocked(api.login).mockRejectedValue(new ApiError(401, 'Invalid email or password'));
    renderWithProviders(<AppRoutes />, { route: '/login' });

    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  it('checks the password length under the field before registering', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/register' });

    await user.type(screen.getByLabelText('Name'), 'Asha');
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(api.register).not.toHaveBeenCalled();
  });

  it('shows server field errors under their fields', async () => {
    const user = userEvent.setup();
    vi.mocked(api.register).mockRejectedValue(
      new ApiError(400, 'Invalid request - email: must be a valid email address', [
        { field: 'email', message: 'must be a valid email address' },
      ]),
    );
    renderWithProviders(<AppRoutes />, { route: '/register' });

    await user.type(screen.getByLabelText('Name'), 'Asha');
    await user.type(screen.getByLabelText('Email'), 'asha@example.co');
    await user.type(screen.getByLabelText('Password'), 'correct-horse');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Email must be a valid email address')).toBeInTheDocument();
  });

  it('shows a duplicate-email conflict in the alert box', async () => {
    const user = userEvent.setup();
    vi.mocked(api.register).mockRejectedValue(new ApiError(409, 'That email is already registered'));
    renderWithProviders(<AppRoutes />, { route: '/register' });

    await user.type(screen.getByLabelText('Name'), 'Asha');
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct-horse');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That email is already registered');
  });

  it('links between login and register', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/login' });
    await user.click(screen.getByRole('link', { name: 'Create an account' }));
    expect(screen.getByRole('heading', { name: 'Create an account' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toBeInTheDocument();
  });

  it('explains a login rate limit (429) and lets the user try again later', async () => {
    const user = userEvent.setup();
    const message = 'Too many failed login attempts. Please wait and try again in 15 minutes.';
    vi.mocked(api.login).mockRejectedValueOnce(new ApiError(429, message)).mockResolvedValueOnce({ user: customer, csrfToken: 'csrf' });
    renderWithProviders(<AppRoutes />, { route: '/login' });

    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'correct-horse');
    await user.click(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: /What's on next, Asha\?/ })).toBeInTheDocument();
  });

  it('explains a registration rate limit (429)', async () => {
    const user = userEvent.setup();
    const message = 'Too many accounts have been created from your network recently. Please wait and try again in 60 minutes.';
    vi.mocked(api.register).mockRejectedValue(new ApiError(429, message));
    renderWithProviders(<AppRoutes />, { route: '/register' });

    await user.type(screen.getByLabelText('Name'), 'Asha');
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-enough-pw');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(session.get()).toBeNull();
  });
});
