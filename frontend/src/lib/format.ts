/** Formatting helpers. Times arrive in UTC and are shown in Indian Standard Time. */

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

/**
 * Times (TB-23). The API stores and sends UTC; the app always shows Indian Standard Time,
 * labelled "IST", whatever the visitor's own time zone. IST is UTC+05:30 all year (no
 * daylight saving), so converting is exact arithmetic.
 */
export const TIME_ZONE = 'Asia/Kolkata';
export const TIME_ZONE_LABEL = 'IST';
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** The IST wall-clock time as a Date whose UTC fields hold it (use getUTC* on the result). */
function istFields(iso: string | Date): Date {
  return new Date(new Date(iso).getTime() + IST_OFFSET_MS);
}

const WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const titleCase = (word: string) => word[0] + word.slice(1).toLowerCase();

/** "8:00 pm" in IST. */
function istTime(iso: string | Date): string {
  const d = istFields(iso);
  const hours = d.getUTCHours();
  return `${hours % 12 === 0 ? 12 : hours % 12}:${pad(d.getUTCMinutes())} ${hours < 12 ? 'am' : 'pm'}`;
}

export interface DateStubParts {
  weekday: string;
  day: string;
  month: string;
  time: string;
}

/** Pieces for the "ticket stub" date block, in IST: FRI · 12 · DEC · 8:00 pm. */
export function dateStubParts(iso: string): DateStubParts {
  const d = istFields(iso);
  return {
    weekday: WEEKDAYS[d.getUTCDay()]!,
    day: String(d.getUTCDate()),
    month: MONTHS[d.getUTCMonth()]!,
    time: istTime(iso),
  };
}

/** e.g. "Fri, 12 Dec 2026, 8:00 pm IST". */
export function formatDateTime(iso: string): string {
  const d = istFields(iso);
  return `${titleCase(WEEKDAYS[d.getUTCDay()]!)}, ${formatDate(iso)}, ${istTime(iso)} ${TIME_ZONE_LABEL}`;
}

/** e.g. "12 Dec 2026" (the IST date). */
export function formatDate(iso: string): string {
  const d = istFields(iso);
  return `${d.getUTCDate()} ${titleCase(MONTHS[d.getUTCMonth()]!)} ${d.getUTCFullYear()}`;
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

/** ISO → value for <input type="datetime-local">, as IST wall-clock time. */
export function toIstInputValue(iso: string): string {
  const d = istFields(iso);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** <input type="datetime-local"> value, read as IST → ISO in UTC, or null if empty/invalid. */
export function fromIstInputValue(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const date = new Date(`${value.length === 16 ? `${value}:00` : value}+05:30`);
  return Number.isNaN(date.getTime()) || toIstInputValue(date.toISOString()) !== value.slice(0, 16) ? null : date.toISOString();
}

/** <input type="date"> value → ISO at the start or end of that day in IST. */
export function istDayBoundary(value: string, edge: 'start' | 'end'): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T${edge === 'start' ? '00:00:00.000' : '23:59:59.999'}+05:30`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

/** Today's date in IST as YYYY-MM-DD. */
export function istToday(now: Date = new Date()): string {
  return toIstInputValue(now.toISOString()).slice(0, 10);
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}
