import type { Category } from '../api/types';

/**
 * One colour per category, used only for small tags and the 6 px card stripe.
 * Class names are written out in full so Tailwind can find them.
 */
export const CATEGORY_STYLES: Record<Category, { label: string; tag: string; stripe: string }> = {
  concert: { label: 'Concert', tag: 'bg-rose-100 text-rose-800 ring-rose-200', stripe: 'bg-rose-500' },
  conference: { label: 'Conference', tag: 'bg-sky-100 text-sky-800 ring-sky-200', stripe: 'bg-sky-500' },
  sports: { label: 'Sports', tag: 'bg-emerald-100 text-emerald-800 ring-emerald-200', stripe: 'bg-emerald-500' },
  theatre: { label: 'Theatre', tag: 'bg-violet-100 text-violet-800 ring-violet-200', stripe: 'bg-violet-500' },
  comedy: { label: 'Comedy', tag: 'bg-amber-100 text-amber-900 ring-amber-200', stripe: 'bg-amber-500' },
  workshop: { label: 'Workshop', tag: 'bg-teal-100 text-teal-800 ring-teal-200', stripe: 'bg-teal-500' },
};
