import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError, SERVER_ERROR_MESSAGE } from '../api/client';
import { api } from '../api/endpoints';
import { AppRoutes } from '../App';
import { renderWithProviders } from '../test/utils';
import { EventForm } from './EventForm';

vi.mock('../api/endpoints', () => ({ api: { register: vi.fn(), login: vi.fn(), me: vi.fn(), listEvents: vi.fn(), searchEvents: vi.fn() } }));

/** TB-25: every problem shows at once, under its field, and can be fixed together. */

async function fill(user: ReturnType<typeof userEvent.setup>, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) {
    const field = screen.getByLabelText(label);
    await user.clear(field);
    if (value) await user.type(field, value);
  }
}

const VALID = { Code: 'ROCK-1', Name: 'Rock Night', Venue: 'Arena', 'Starts at (IST)': '2031-05-01T19:30', 'Price (₹)': '500', Seats: '100' };

describe('ApiError.fieldErrorsFor', () => {
  it('maps details to readable messages per field and flags unknown fields', () => {
    const err = new ApiError(400, 'Invalid request', [
      { field: 'price', message: 'must be at least 0' },
      { field: 'price', message: 'must have at most 2 decimal places' },
      { field: 'startsAt', message: 'Event date must be in the future' },
      { field: 'body', message: 'contains a field that is not allowed' },
    ]);
    expect(err.fieldErrorsFor({ price: 'Price', startsAt: 'Date' })).toEqual({
      fields: { price: 'Price must be at least 0', startsAt: 'Event date must be in the future' },
      unmatched: true,
    });
  });
});

describe('event form', () => {
  it('shows every client-side problem at once and sends nothing', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} onCancel={vi.fn()} />);
    await fill(user, { ...VALID, Code: '!', Venue: '', 'Starts at (IST)': '2020-01-01T10:00', 'Price (₹)': '10.555', Seats: '2000000' });
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    for (const message of [
      '2-24 letters, digits, "-" or "_"',
      'Venue is required',
      'Event date must be in the future',
      'Price can have at most 2 decimal places',
      'Seats must be at most 1,000,000',
    ]) {
      expect(screen.getByText(message)).toBeInTheDocument();
    }
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('several server errors land under their fields together; fixing one clears only that one', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError(400, 'Invalid request - startsAt: Event date must be in the future; code: is already in use', [
        { field: 'startsAt', message: 'Event date must be in the future' },
        { field: 'code', message: 'is already in use' },
      ]),
    );
    render(<EventForm onSubmit={onSubmit} onCancel={vi.fn()} />);
    await fill(user, VALID);
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    expect(await screen.findByText('Code is already in use')).toBeInTheDocument();
    expect(screen.getByText('Event date must be in the future')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); // no summary needed: all are on fields

    await user.type(screen.getByLabelText('Code'), 'X');
    expect(screen.queryByText('Code is already in use')).not.toBeInTheDocument();
    expect(screen.getByText('Event date must be in the future')).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('a detail for a field the form lacks also shows the overall message', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError(400, 'Invalid request - body: contains a field that is not allowed; name: is required', [
        { field: 'body', message: 'contains a field that is not allowed' },
        { field: 'name', message: 'is required' },
      ]),
    );
    render(<EventForm onSubmit={onSubmit} onCancel={vi.fn()} />);
    await fill(user, VALID);
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(await screen.findByText('Name is required')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('contains a field that is not allowed');
  });

  it('an unexpected server error is a general message, never a field error', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(500, SERVER_ERROR_MESSAGE, [], { kind: 'server' }));
    render(<EventForm onSubmit={onSubmit} onCancel={vi.fn()} />);
    await fill(user, VALID);
    await user.click(screen.getByRole('button', { name: 'Create event' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(SERVER_ERROR_MESSAGE);
    expect(screen.getByLabelText('Code')).not.toHaveAttribute('aria-invalid', 'true');
  });
});

describe('registration form', () => {
  it('shows all problems together, and a taken email under the email field', async () => {
    const user = userEvent.setup();
    vi.mocked(api.register).mockRejectedValue(
      new ApiError(409, 'That email is already registered', [{ field: 'email', message: 'is already registered' }]),
    );
    renderWithProviders(<AppRoutes />, { route: '/register' });

    await user.click(screen.getByRole('button', { name: 'Create account' }));
    expect(screen.getByText('Please tell us your name')).toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(api.register).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Name'), 'Asha');
    expect(screen.queryByText('Please tell us your name')).not.toBeInTheDocument();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument(); // others stay until fixed
    await user.type(screen.getByLabelText('Email'), 'asha@example.com');
    await user.type(screen.getByLabelText('Password'), 'long-enough');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    const emailField = screen.getByLabelText('Email').closest('div')!;
    expect(await within(emailField.parentElement!).findByText('Email is already registered')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
