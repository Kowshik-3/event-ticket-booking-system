import { useCallback, useEffect, useState, type RefObject } from 'react';

/** The current time, refreshed every `intervalMs` so "has started" labels stay correct. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** `value`, but only after it has stopped changing for `delayMs`. */
export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/**
 * After a failed submit, moves focus to the first field marked aria-invalid inside `ref`
 * (TB-12): screen readers then read its label and error. Call the returned function after
 * setting the errors; the focus happens once they are on screen.
 */
export function useFocusFirstInvalid(ref: RefObject<HTMLElement | null>): () => void {
  const [request, setRequest] = useState(0);
  useEffect(() => {
    if (request === 0) return;
    ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [request, ref]);
  return useCallback(() => setRequest((n) => n + 1), []);
}

/** Sets the browser tab title to "<title> · Ticketbooth" while the page is shown (TB-21). */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · Ticketbooth`;
    return () => {
      document.title = previous;
    };
  }, [title]);
}

/** Whether a CSS media query matches, kept up to date (false without matchMedia, e.g. in tests). */
export function useMediaQuery(query: string, fallback = false): boolean {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : fallback);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
