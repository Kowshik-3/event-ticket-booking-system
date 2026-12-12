import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

export interface ToastLink {
  to: string;
  label: string;
}

interface Toast {
  id: number;
  message: string;
  link?: ToastLink;
}

interface ToastValue {
  notify(message: string, options?: { link?: ToastLink }): void;
}

const ToastContext = createContext<ToastValue | null>(null);
export const TOAST_MS = 6000;

/**
 * Small confirmation messages in the bottom corner (TB-24).
 * - Read out politely by screen readers (one live region that is always on the page).
 * - A message can carry a link, e.g. "View in My bookings".
 * - It stays while the pointer is over it or focus is inside it, and the countdown resumes
 *   with the time it had left; Escape or ✕ dismisses it.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback((message: string, options?: { link?: ToastLink }) => {
    const id = nextId.current++;
    setToasts((current) => [...current, { id, message, link: options?.link }]);
  }, []);

  const value = useMemo(() => ({ notify }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:items-end"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const remaining = useRef(TOAST_MS);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hovered = useRef(false);
  const focused = useRef(false);
  const dismissRef = useRef(() => onDismiss(toast.id));
  dismissRef.current = () => onDismiss(toast.id);

  const run = useCallback(() => {
    if (timer.current !== undefined) return;
    startedAt.current = Date.now();
    timer.current = setTimeout(() => dismissRef.current(), Math.max(remaining.current, 0));
  }, []);
  const pause = useCallback(() => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current);
    timer.current = undefined;
    remaining.current -= Date.now() - startedAt.current;
  }, []);
  const sync = () => (hovered.current || focused.current ? pause() : run());

  useEffect(() => {
    run();
    return () => clearTimeout(timer.current);
  }, [run]);

  return (
    <div
      className="pointer-events-auto flex max-w-sm items-start gap-3 rounded-lg border border-ink bg-ink px-4 py-3 text-sm text-card shadow-xl"
      onMouseEnter={() => {
        hovered.current = true;
        sync();
      }}
      onMouseLeave={() => {
        hovered.current = false;
        sync();
      }}
      onFocus={() => {
        focused.current = true;
        sync();
      }}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        focused.current = false;
        sync();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDismiss(toast.id);
      }}
    >
      <span aria-hidden="true" className="text-accent-light">
        ●
      </span>
      <span className="flex-1">
        {toast.message}
        {toast.link && (
          <>
            {' '}
            <Link
              to={toast.link.to}
              className="font-semibold text-accent-light underline underline-offset-2 hover:text-card"
              onClick={() => onDismiss(toast.id)}
            >
              {toast.link.label}
            </Link>
          </>
        )}
      </span>
      <button
        type="button"
        className="cursor-pointer text-card/70 hover:text-card"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
      >
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  );
}

export function useToast(): ToastValue {
  const value = useContext(ToastContext);
  if (!value) throw new Error('useToast must be used inside <ToastProvider>');
  return value;
}
