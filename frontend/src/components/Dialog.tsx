import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';

/** What the form inside a dialog reports, so the dialog knows whether it may close. */
interface DialogGuard {
  /** A request is in flight: Escape, the backdrop and ✕ do nothing until it settles. */
  busy: boolean;
  /** Unsaved changes: closing asks before discarding them. */
  dirty: boolean;
}

interface DialogContextValue {
  setGuard(guard: DialogGuard): void;
  /** Close as the user asked (Cancel, ✕, Escape, backdrop), honouring busy and dirty. */
  requestClose(): void;
}

const DialogContext = createContext<DialogContextValue | null>(null);

export const DISCARD_PROMPT = 'Discard your unsaved changes?';

/**
 * For content inside a <Dialog>: report whether a request is running and whether there are
 * unsaved changes. Returns `requestClose`, for a Cancel button that should follow the same rules.
 */
export function useDialogGuard(busy: boolean, dirty = false): (() => void) | undefined {
  const context = useContext(DialogContext);
  useEffect(() => {
    context?.setGuard({ busy, dirty });
  }, [context, busy, dirty]);
  useEffect(() => () => context?.setGuard({ busy: false, dirty: false }), [context]);
  return context?.requestClose;
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open dialogs, newest last: only the top one reacts to Escape and Tab. */
const openDialogs: symbol[] = [];
let scrollLocks = 0;
let savedOverflow = '';

/**
 * Modal dialog (TB-07).
 * - Focus moves to the element marked `data-autofocus`, else the first field, else the first
 *   button that isn't ✕; Tab and Shift+Tab stay inside; focus returns to the element that
 *   opened it when it closes.
 * - The page behind doesn't scroll while it is open.
 * - Escape, the backdrop and ✕ close it, except while a request runs; unsaved changes are
 *   confirmed first (see useDialogGuard).
 * - Named by its title, described by `description` when given.
 */
export function Dialog({
  title,
  description,
  describedBy,
  onClose,
  children,
  wide = false,
  busy = false,
  dirty = false,
}: {
  title: string;
  /** Same as useDialogGuard, for a component that renders the dialog itself. */
  busy?: boolean;
  dirty?: boolean;
  /** A sentence read out after the title. */
  description?: ReactNode;
  /** Or: the id of content inside the dialog that describes it. */
  describedBy?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const guard = useRef<DialogGuard>({ busy: false, dirty: false });
  const props = useRef<DialogGuard>({ busy, dirty });
  props.current = { busy, dirty };

  const requestClose = useCallback(() => {
    if (guard.current.busy || props.current.busy) return;
    if ((guard.current.dirty || props.current.dirty) && !window.confirm(DISCARD_PROMPT)) return;
    closeRef.current();
  }, []);
  const context = useMemo<DialogContextValue>(
    () => ({
      setGuard: (next) => {
        guard.current = next;
      },
      requestClose,
    }),
    [requestClose],
  );

  // Before paint: remember who opened the dialog, lock scrolling, move focus in.
  useLayoutEffect(() => {
    const id = Symbol('dialog');
    openDialogs.push(id);
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (scrollLocks++ === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    const panel = panelRef.current;
    const target =
      panel?.querySelector<HTMLElement>('[data-autofocus]') ??
      panel?.querySelector<HTMLElement>('input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])') ??
      [...(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])].find((el) => !el.hasAttribute('data-dialog-close')) ??
      panel;
    target?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (openDialogs[openDialogs.length - 1] !== id) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.closest('[hidden], [inert]'));
      if (focusable.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      const active = document.activeElement;
      const inside = active instanceof Node && panel.contains(active);
      if (event.shiftKey && (active === first || !inside || active === panel)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openDialogs.splice(openDialogs.indexOf(id), 1);
      if (--scrollLocks === 0) document.body.style.overflow = savedOverflow;
      // Back to the opener if it is still on the page; otherwise the caller decides.
      if (opener && opener.isConnected) opener.focus();
    };
  }, [requestClose]);

  return (
    <DialogContext.Provider value={context}>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto overscroll-contain bg-ink/50 p-4 sm:items-center"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) requestClose();
        }}
        data-testid="dialog-backdrop"
      >
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          aria-describedby={description ? descriptionId : describedBy}
          tabIndex={-1}
          className={`my-auto w-full ${wide ? 'max-w-2xl' : 'max-w-md'} rounded-xl border border-line bg-card shadow-2xl focus:outline-none`}
        >
          <header className="flex items-center justify-between border-b border-dashed border-line px-5 py-4">
            <h2 id={titleId} className="font-display text-xl font-semibold">
              {title}
            </h2>
            <button
              type="button"
              onClick={requestClose}
              className="cursor-pointer rounded p-1 text-muted hover:text-ink"
              aria-label={`Close ${title}`}
              aria-disabled={busy || undefined}
              data-dialog-close
            >
              <span aria-hidden="true">✕</span>
            </button>
          </header>
          <div className="px-5 py-4">
            {description && (
              <p id={descriptionId} className="mb-4 text-sm text-muted">
                {description}
              </p>
            )}
            {children}
          </div>
        </div>
      </div>
    </DialogContext.Provider>
  );
}

