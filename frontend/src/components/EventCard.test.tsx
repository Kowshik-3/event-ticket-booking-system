import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { daysFromNow, makeEvent } from '../test/utils';
import { EventCard } from './EventCard';

const now = new Date();

describe('EventCard', () => {
  it('shows the event details and an enabled Book button', async () => {
    const onBook = vi.fn();
    const event = makeEvent({ code: 'OPEN-MIC-14', name: 'Open Mic Night', price: 299, seatsAvailable: 60, category: 'comedy' });
    render(<EventCard event={event} now={now} onBook={onBook} />);

    expect(screen.getByRole('heading', { name: 'Open Mic Night' })).toBeInTheDocument();
    expect(screen.getByText('OPEN-MIC-14')).toBeInTheDocument();
    expect(screen.getByText('Comedy')).toBeInTheDocument();
    expect(screen.getByText('₹299')).toBeInTheDocument();
    expect(screen.getByText('60 seats left')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Book Open Mic Night' }));
    expect(onBook).toHaveBeenCalledWith(event);
  });

  it('disables the button with "Sold out" when no seats are left (AC19)', () => {
    render(<EventCard event={makeEvent({ seatsAvailable: 0 })} now={now} onBook={vi.fn()} />);
    const button = screen.getByRole('button', { name: /Sold out/ });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Sold out');
    expect(screen.getByText('No seats left')).toBeInTheDocument();
  });

  it('disables the button with "Already started" for an event that has begun (AC19)', () => {
    render(<EventCard event={makeEvent({ startsAt: daysFromNow(-0.01) })} now={now} onBook={vi.fn()} />);
    const button = screen.getByRole('button', { name: /Already started/ });
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Already started');
  });

  it('warns when 10 or fewer seats remain (N2)', () => {
    render(<EventCard event={makeEvent({ seatsAvailable: 2 })} now={now} onBook={vi.fn()} />);
    expect(screen.getByText('Only 2 seats left')).toHaveClass('text-accent');
  });
});
