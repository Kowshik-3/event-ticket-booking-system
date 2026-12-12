/** Formatting helpers. Times arrive in UTC and are shown in the browser's time zone. */

const wholeRupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});
const rupeesAndPaise = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** ₹1,500 for whole amounts, ₹1,499.50 otherwise, with Indian digit grouping (₹1,00,000). */
export function formatPrice(amount: number): string {
  return Number.isInteger(amount) ? wholeRupees.format(amount) : rupeesAndPaise.format(amount);
}

export interface DateStubParts {
  weekday: string;
  day: string;
  month: string;
  time: string;
}

/** Pieces for the "ticket stub" date block: FRI · 12 · DEC · 8:00 pm. */
export function dateStubParts(iso: string): DateStubParts {
  const date = new Date(iso);
  return {
    weekday: date.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase(),
    day: String(date.getDate()),
    month: date.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase(),
    time: date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }),
  };
}

/** e.g. "Fri, 12 Dec 2026, 8:00 pm". */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/** e.g. "12 Dec 2026". */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** The seats line on an event card. */
export function seatsNote(seats: number): { text: string; low: boolean } {
  if (seats === 0) return { text: 'No seats left', low: true };
  if (seats <= 10) return { text: `Only ${pluralize(seats, 'seat')} left`, low: true };
  return { text: `${seats.toLocaleString('en-IN')} seats left`, low: false };
}

export function hasStarted(startsAt: string, now: Date): boolean {
  return new Date(startsAt).getTime() <= now.getTime();
}

/** Booking reference shown on tickets: REF #000031. */
export function bookingRef(id: number): string {
  return `REF #${String(id).padStart(6, '0')}`;
}

export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? fullName;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** ISO → value for <input type="datetime-local"> in local time. */
export function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** <input type="datetime-local"> value (local time) → ISO in UTC, or null if empty/invalid. */
export function fromLocalInputValue(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** <input type="date"> value → ISO at the start or end of that local day. */
export function localDayBoundary(value: string, edge: 'start' | 'end'): string | undefined {
  if (!value) return undefined;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return undefined;
  const date =
    edge === 'start' ? new Date(year, month - 1, day, 0, 0, 0, 0) : new Date(year, month - 1, day, 23, 59, 59, 999);
  return date.toISOString();
}
