import { pageNumbers } from '../lib/paging';

/**
 * Previous / numbered / Next page links (TB-27). Buttons, so the caller decides what a page
 * change does (update the address, reload a list). The current page has aria-current.
 */
export function Pagination({
  page,
  totalPages,
  onChange,
  label = 'Pages',
  disabled = false,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  label?: string;
  disabled?: boolean;
}) {
  if (totalPages <= 1) return null;
  const go = (target: number) => () => {
    if (target !== page && target >= 1 && target <= totalPages) onChange(target);
  };
  const base = 'min-w-9 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed';
  return (
    <nav aria-label={label} className="mt-6 flex flex-wrap items-center justify-center gap-1">
      <button type="button" className={`${base} btn-secondary`} onClick={go(page - 1)} disabled={disabled || page <= 1}>
        <span aria-hidden="true">← </span>Previous
      </button>
      <ul className="flex flex-wrap items-center gap-1">
        {pageNumbers(page, totalPages).map((n, i) =>
          n === null ? (
            <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-muted">
              …
            </li>
          ) : (
            <li key={n}>
              <button
                type="button"
                className={`${base} cursor-pointer ${n === page ? 'border-ink bg-ink text-card' : 'border-field bg-card text-ink hover:border-ink'}`}
                aria-current={n === page ? 'page' : undefined}
                aria-label={`Page ${n}`}
                onClick={go(n)}
                disabled={disabled}
              >
                {n}
              </button>
            </li>
          ),
        )}
      </ul>
      <button type="button" className={`${base} btn-secondary`} onClick={go(page + 1)} disabled={disabled || page >= totalPages}>
        Next<span aria-hidden="true"> →</span>
      </button>
    </nav>
  );
}
