import type { Page } from '../api/types';

/** A Page from the API, or a whole list (an older server, or a test double) as a single page. */
export function asPage<T>(list: T[] | Page<T>): Page<T> {
  if (!Array.isArray(list)) return list;
  return { items: list, page: 1, pageSize: Math.max(list.length, 1), total: list.length, totalPages: list.length ? 1 : 0 };
}

/** Page numbers to show: always the first, last and two around the current, with gaps as null. */
export function pageNumbers(current: number, total: number): (number | null)[] {
  const wanted = new Set([1, total, current - 1, current, current + 1].filter((n) => n >= 1 && n <= total));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1]! > 1) out.push(null);
    out.push(n);
  });
  return out;
}
