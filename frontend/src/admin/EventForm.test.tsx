import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { makeEvent } from '../test/utils';
import { EventForm } from './EventForm';

async function fillCreateForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Code'), 'rock-2030');
  await user.selectOptions(screen.getByLabelText('Category'), 'sports');
  await user.type(screen.getByLabelText('Name'), 'Rock Night');
  await user.type(screen.getByLabelText('Venue'), 'Arena, Mumbai');
  await user.type(screen.getByLabelText('Starts at (IST)'), '2030-05-01T19:30');
  await user.type(screen.getByLabelText('Price (₹)'), '1499.5');
  await user.clear(screen.getByLabelText('Seats'));
  await user.type(screen.getByLabelText('Seats'), '120');
}

describe('EventForm', () => {
  it('sends a full create body with numbers and a UTC date', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<EventForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    await fillCreateForm(user);
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    expect(onSubmit).toHaveBeenCalledWith({
      code: 'rock-2030',
      category: 'sports',
      name: 'Rock Night',
      venue: 'Arena, Mumbai',
      description: '',
      startsAt: '2030-05-01T14:00:00.000Z', // 19:30 IST, whatever the browser's time zone (TB-23)
      price: 1499.5,
      seatsAvailable: 120,
    });
  });

  it('checks required fields before sending', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<EventForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Create event' }));

    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Pick a date and time')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows a duplicate code from the server under the code field (E10)', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiError(409, 'Event code ROCK-2030 is already in use', [{ field: 'code', message: 'is already in use' }]),
    );
    render(<EventForm onSubmit={onSubmit} onCancel={vi.fn()} />);

    await fillCreateForm(user);
    await user.click(screen.getByRole('button', { name: 'Create event' }));

    expect(await screen.findByText('Code is already in use')).toBeInTheDocument();
  });

  it('on edit, has no seats field and sends only what changed', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const event = makeEvent({ code: 'JAZZ', name: 'Jazz', price: 500 });
    render(<EventForm event={event} onSubmit={onSubmit} onCancel={vi.fn()} />);

    expect(screen.queryByLabelText('Seats')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Code')).toHaveValue('JAZZ');

    await user.clear(screen.getByLabelText('Name'));
    await user.type(screen.getByLabelText('Name'), 'Late Jazz');
    await user.clear(screen.getByLabelText('Price (₹)'));
    await user.type(screen.getByLabelText('Price (₹)'), '650');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSubmit).toHaveBeenCalledWith({ name: 'Late Jazz', price: 650 });
  });

  it('says so when nothing has changed', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<EventForm event={makeEvent()} onSubmit={onSubmit} onCancel={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Nothing has changed yet.');
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
