import { useState, type ReactNode } from 'react';
import { errorMessage, errorReference } from '../api/client';
import type { Category } from '../api/types';
import { CATEGORY_STYLES } from '../lib/categories';
import { dateStubParts } from '../lib/format';

/** Red alert box for errors that don't belong to a single field. */
export function Alert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      {children}
    </div>
  );
}

/**
 * A failed load or action: a friendly message, a support reference for server-side
 * failures, and a Retry button when `onRetry` is given (only pass it for actions that are
 * safe to repeat, such as loading a list).
 */
export function ErrorPanel({
  error,
  fallback,
  onRetry,
  retryLabel = 'Try again',
}: {
  error: unknown;
  fallback: string;
  onRetry?: () => unknown;
  retryLabel?: string;
}) {
  const [retrying, setRetrying] = useState(false);
  const reference = errorReference(error);

  async function retry() {
    setRetrying(true);
    try {
      await onRetry?.();
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
      <div className="min-w-0 flex-1">
        <p>{errorMessage(error, fallback)}</p>
        {reference && <p className="mt-0.5 font-mono text-[11px] text-red-700/80">Reference: {reference}</p>}
      </div>
      {onRetry && (
        <button type="button" className="btn-secondary px-3 py-1.5" onClick={() => void retry()} disabled={retrying}>
          {retrying ? 'Trying again…' : retryLabel}
        </button>
      )}
    </div>
  );
}

export function CategoryTag({ category }: { category: Category }) {
  const style = CATEGORY_STYLES[category];
  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider uppercase ring-1 ring-inset ${style.tag}`}
    >
      {style.label}
    </span>
  );
}

/** The left-hand "stub" of a ticket: weekday, day, month and time. */
export function DateStub({ startsAt, muted = false }: { startsAt: string; muted?: boolean }) {
  const parts = dateStubParts(startsAt);
  return (
    <div
      className={`flex w-20 shrink-0 flex-col items-center justify-center border-r border-dashed border-line px-2 py-4 text-center font-mono sm:w-24 ${muted ? 'opacity-60' : ''}`}
      aria-label={`${parts.weekday} ${parts.day} ${parts.month} at ${parts.time}`}
    >
      <span className="text-[11px] tracking-widest text-muted">{parts.weekday}</span>
      <span className="font-display text-3xl leading-tight font-semibold text-ink">{parts.day}</span>
      <span className="text-xs font-semibold tracking-widest text-accent">{parts.month}</span>
      <span className="mt-1 text-[11px] text-muted">{parts.time}</span>
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="field-label">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${htmlFor}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 ${light ? 'text-card' : 'text-ink'}`}>
      <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden="true">
        <path
          fill="#d9480f"
          d="M4 8a2 2 0 0 1 2-2h20a2 2 0 0 1 2 2v4a4 4 0 0 0 0 8v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-4a4 4 0 0 0 0-8z"
        />
        <path stroke="#fffdf8" strokeWidth="1.5" strokeDasharray="2 2" d="M20 8v16" />
      </svg>
      <span className="font-display text-xl font-semibold tracking-tight">Ticketbooth</span>
    </span>
  );
}
