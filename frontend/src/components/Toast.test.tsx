import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOAST_MS, ToastProvider, useToast } from './Toast';

/** TB-24: links that work, a countdown that pauses, keyboard dismissal, polite announcements. */
function Trigger({ link = true }: { link?: boolean }) {
  const { notify } = useToast();
  return (
    <button type="button" onClick={() => notify('Booked 2 tickets for Tughlaq.', link ? { link: { to: '/bookings', label: 'View in My bookings' } } : undefined)}>
      Notify
    </button>
  );
}

function renderToasts(link = true) {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <ToastProvider>
        <Routes>
          <Route path="/" element={<Trigger link={link} />} />
          <Route path="/bookings" element={<h1>My bookings</h1>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );
}

describe('toasts (TB-24)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const show = () => fireEvent.click(screen.getByRole('button', { name: 'Notify' }));
  const toast = () => screen.queryByText('Booked 2 tickets for Tughlaq.', { exact: false });

  it('is announced in a polite live region and the link opens My bookings', () => {
    renderToasts();
    show();
    const region = screen.getByRole('status', { name: 'Notifications' });
    expect(region).toHaveAttribute('aria-live', 'polite');
    expect(region).toContainElement(toast());
    fireEvent.click(screen.getByRole('link', { name: 'View in My bookings' }));
    expect(screen.getByRole('heading', { name: 'My bookings' })).toBeInTheDocument();
    expect(toast()).not.toBeInTheDocument();
  });

  it('dismisses itself after a while', () => {
    renderToasts(false);
    show();
    act(() => vi.advanceTimersByTime(TOAST_MS - 1));
    expect(toast()).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(toast()).not.toBeInTheDocument();
  });

  it('pauses while hovered and resumes with the time it had left', () => {
    renderToasts();
    show();
    act(() => vi.advanceTimersByTime(4000));
    const card = toast()!.closest('div')!;
    fireEvent.mouseEnter(card);
    act(() => vi.advanceTimersByTime(60_000));
    expect(toast()).toBeInTheDocument();
    fireEvent.mouseLeave(card);
    act(() => vi.advanceTimersByTime(TOAST_MS - 4000 - 1));
    expect(toast()).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(toast()).not.toBeInTheDocument();
  });

  it('pauses while focus is inside (keyboard users), and Escape or ✕ dismisses it', () => {
    renderToasts();
    show();
    const link = screen.getByRole('link', { name: 'View in My bookings' });
    act(() => link.focus());
    act(() => vi.advanceTimersByTime(60_000));
    expect(toast()).toBeInTheDocument();
    fireEvent.keyDown(link, { key: 'Escape' });
    expect(toast()).not.toBeInTheDocument();

    show();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(toast()).not.toBeInTheDocument();
  });
});
