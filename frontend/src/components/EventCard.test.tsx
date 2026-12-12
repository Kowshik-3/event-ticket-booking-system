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

describe('full descriptions (TB-10)', () => {
  const long = `${'A long evening of music. '.repeat(12)}\nDoors open at 7.\nNo re-entry.`;

  it('a long description can be expanded and collapsed, with line breaks kept', async () => {
    const user = userEvent.setup();
    render(<EventCard event={makeEvent({ name: 'Raga Night', description: long })} now={new Date()} onBook={vi.fn()} />);
    const text = screen.getByText(/A long evening of music/);
    expect(text).toHaveClass('line-clamp-3', 'whitespace-pre-line');
    expect(text.textContent).toBe(long); // never cut in the DOM: screen readers get all of it

    const toggle = screen.getByRole('button', { name: 'Show full description of Raga Night' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', text.id);
    await user.click(toggle);
    expect(text).not.toHaveClass('line-clamp-3');
    expect(screen.getByRole('button', { name: 'Show less of Raga Night' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('a short description shows whole, with no toggle', () => {
    render(<EventCard event={makeEvent({ description: 'Short and sweet.' })} now={new Date()} onBook={vi.fn()} />);
    expect(screen.getByText('Short and sweet.')).not.toHaveClass('line-clamp-3');
    expect(screen.queryByRole('button', { name: /description/ })).not.toBeInTheDocument();
  });
});
