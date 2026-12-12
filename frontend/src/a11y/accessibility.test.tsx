import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { api } from '../api/endpoints';
import { AppRoutes } from '../App';
import { AddSeatsDialog } from '../admin/AdminDialogs';
import { EventForm } from '../admin/EventForm';
import { DISCARD_PROMPT, Dialog } from '../components/Dialog';
import { Field } from '../components/ui';
import { MyBookingsPage } from '../pages/MyBookingsPage';
import { customer, deferred, makeBooking, makeEvent, renderWithProviders } from '../test/utils';

vi.mock('../api/endpoints', () => ({
  api: {
    myBookings: vi.fn(),
    cancelBooking: vi.fn(),
    listEvents: vi.fn(),
    searchEvents: vi.fn(),
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

afterEach(() => vi.restoreAllMocks());

/** A page with a button that opens a dialog containing a form. */
function Harness({ busy = false, dirty = false, onClose }: { busy?: boolean; dirty?: boolean; onClose?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <Dialog
          title="Edit thing"
          description="Change the thing's name."
          busy={busy}
          dirty={dirty}
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
        >
          <input aria-label="First field" />
          <button type="button">Middle</button>
          <button type="button">Last</button>
        </Dialog>
      )}
    </>
  );
}

describe('dialogs (TB-07)', () => {
  it('names and describes itself, focuses the first field, traps Tab and restores focus on close', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    await user.click(opener);

    const dialog = screen.getByRole('dialog', { name: 'Edit thing' });
    expect(dialog).toHaveAccessibleDescription("Change the thing's name.");
    expect(screen.getByLabelText('First field')).toHaveFocus();
    expect(document.body.style.overflow).toBe('hidden');

    await user.tab(); // Middle
    await user.tab(); // Last
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();
    await user.tab(); // wraps to the first focusable: the ✕ button in the header
    expect(within(dialog).getByRole('button', { name: 'Close Edit thing' })).toHaveFocus();
    await user.tab({ shift: true }); // and back round to the end
    expect(screen.getByRole('button', { name: 'Last' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('the backdrop closes it; nothing closes it while a request runs', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const { rerender } = render(<Harness busy onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Open' }));

    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('dialog-backdrop'));
    await user.click(screen.getByRole('button', { name: 'Close Edit thing' }));
    expect(onClose).not.toHaveBeenCalled();

    rerender(<Harness onClose={onClose} />);
    await user.click(screen.getByTestId('dialog-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks before discarding unsaved changes', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    render(<Harness dirty />);
    await user.click(screen.getByRole('button', { name: 'Open' }));

    await user.keyboard('{Escape}');
    expect(confirm).toHaveBeenCalledWith(DISCARD_PROMPT);
    expect(screen.getByRole('dialog')).toBeInTheDocument(); // "Cancel" in the prompt keeps it open
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('the event form: unchanged closes at once, edited asks first, and Cancel follows the same rule', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const onClose = vi.fn();
    render(
      <Dialog title="Edit event" onClose={onClose} wide>
        <EventForm event={makeEvent()} onSubmit={vi.fn()} onCancel={onClose} />
      </Dialog>,
    );
    expect(screen.getByLabelText('Code')).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.type(screen.getByLabelText('Name'), ' Live');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(confirm).toHaveBeenCalledWith(DISCARD_PROMPT);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a submitting form cannot be dismissed', async () => {
    const user = userEvent.setup();
    const pending = deferred<void>();
    const onClose = vi.fn();
    render(<AddSeatsDialog event={makeEvent()} onClose={onClose} onSubmit={() => pending.promise} />);
    await user.click(screen.getByRole('button', { name: 'Add seats' }));
    await user.keyboard('{Escape}');
    await user.click(screen.getByTestId('dialog-backdrop'));
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => pending.resolve());
  });
});

describe('form errors (TB-12)', () => {
  it('Field links its error and marks the control invalid and required, without relying on colour', () => {
    render(
      <Field label="Email" htmlFor="email" error="Enter a valid email address" required>
        <input id="email" aria-describedby="email-hint" />
      </Field>,
    );
    const input = screen.getByLabelText('Email');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'email-hint email-error');
    expect(screen.getByText('Error:')).toHaveClass('sr-only');
    expect(screen.getByText('⚠')).toBeInTheDocument();
  });

  it('a failed submit focuses the first invalid field, and its error is its description', async () => {
    const user = userEvent.setup();
    renderWithProviders(<AppRoutes />, { route: '/register' });
    await user.type(screen.getByLabelText('Name'), 'Asha');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    const email = screen.getByLabelText('Email');
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription('Error: Enter a valid email address');
  });

  it('server field errors also move focus to the first one', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn().mockRejectedValue(new ApiError(409, 'Event code X is already in use', [{ field: 'code', message: 'is already in use' }]));
    render(<EventForm event={makeEvent()} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText('Name'), '!');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Code is already in use')).toBeInTheDocument();
    expect(screen.getByLabelText('Code')).toHaveFocus();
  });
});

describe('cancellation (TB-20)', () => {
  const booking = makeBooking({ id: 31, event: { name: 'Kolkata Derby' } });

  it('labels name the event, focus moves into the question and back, and Escape keeps the booking', async () => {
    const user = userEvent.setup();
    vi.mocked(api.myBookings).mockResolvedValue([booking]);
    renderWithProviders(<MyBookingsPage />, { user: customer });

    const start = await screen.findByRole('button', { name: 'Cancel booking for Kolkata Derby' });
    await user.click(start);
    const keep = screen.getByRole('button', { name: "Keep it: don't cancel Kolkata Derby" });
    expect(keep).toHaveFocus();
    expect(screen.getByRole('group', { name: 'Cancel your booking for Kolkata Derby?' })).toBeInTheDocument();
    await user.click(keep);
    expect(screen.getByRole('button', { name: 'Cancel booking for Kolkata Derby' })).toHaveFocus();

    await user.keyboard('{Enter}'); // reopen with the keyboard
    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Cancel booking for Kolkata Derby' })).toHaveFocus();
  });

  it('sends one request however often "Yes, cancel" is pressed, then focuses the cancelled ticket', async () => {
    const user = userEvent.setup();
    const pending = deferred<typeof booking>();
    vi.mocked(api.myBookings).mockResolvedValue([booking]);
    vi.mocked(api.cancelBooking).mockReturnValue(pending.promise);
    renderWithProviders(<MyBookingsPage />, { user: customer });

    await user.click(await screen.findByRole('button', { name: /^Cancel booking/ }));
    const yes = screen.getByRole('button', { name: 'Yes, cancel my booking for Kolkata Derby' });
    await user.dblClick(yes);
    await user.keyboard('{Enter}');
    expect(api.cancelBooking).toHaveBeenCalledTimes(1);

    await act(async () => pending.resolve({ ...booking, status: 'cancelled', cancelledAt: new Date().toISOString() }));
    expect(screen.getByRole('article', { name: /Kolkata Derby, cancelled/ })).toHaveFocus();
  });
});

describe('page structure (TB-21)', () => {
  it('each page sets its title and has one h1; the login h1 is visible at every width', async () => {
    renderWithProviders(<AppRoutes />, { route: '/login' });
    expect(screen.getByRole('heading', { level: 1, name: 'Log in' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(document.title).toBe('Log in · Ticketbooth');
  });

  it('signed-in pages: skip link to #main, landmarks, a title, and headings in order', async () => {
    const user = userEvent.setup();
    vi.mocked(api.myBookings).mockResolvedValue([makeBooking({ id: 9 })]);
    renderWithProviders(<AppRoutes />, { route: '/bookings', user: customer });
    await screen.findByText('REF #000009', { exact: false });

    expect(document.title).toBe('My bookings · Ticketbooth');
    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    const levels = screen.getAllByRole('heading').map((h) => Number(h.tagName[1]));
    expect(levels[0]).toBe(1);
    levels.forEach((level, i) => i > 0 && expect(level - levels[i - 1]!).toBeLessThanOrEqual(1));

    await user.tab();
    const skip = screen.getByRole('link', { name: 'Skip to main content' });
    expect(skip).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('the events page has an h2 above the event cards', async () => {
    vi.mocked(api.listEvents).mockResolvedValue([makeEvent()]);
    renderWithProviders(<AppRoutes />, { route: '/', user: customer });
    await screen.findByRole('heading', { level: 3 });
    expect(screen.getByRole('heading', { level: 2, name: 'Upcoming events' })).toBeInTheDocument();
    expect(document.title).toBe('Events · Ticketbooth');
  });
});
