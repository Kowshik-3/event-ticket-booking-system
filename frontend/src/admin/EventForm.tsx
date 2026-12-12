import { useRef, useState, type FormEvent } from 'react';
import { ApiError, errorMessage } from '../api/client';
import { CATEGORIES, type Category, type EventDetailsInput, type EventInput, type TicketEvent } from '../api/types';
import { useDialogGuard } from '../components/Dialog';
import { Alert, Field } from '../components/ui';
import { CATEGORY_STYLES } from '../lib/categories';
import { fromLocalInputValue, toLocalInputValue } from '../lib/format';
import { useFocusFirstInvalid } from '../lib/hooks';

interface FormValues {
  code: string;
  category: Category;
  name: string;
  venue: string;
  description: string;
  startsAt: string;
  price: string;
  seatsAvailable: string;
}

type Errors = Partial<Record<keyof FormValues, string>>;

const valuesFrom = (event?: TicketEvent): FormValues => ({
  code: event?.code ?? '',
  category: event?.category ?? 'concert',
  name: event?.name ?? '',
  venue: event?.venue ?? '',
  description: event?.description ?? '',
  startsAt: event ? toLocalInputValue(event.startsAt) : '',
  price: event ? String(event.price) : '',
  seatsAvailable: '100',
});

/** Labels for mapping the API's field errors onto this form. */
const FIELD_LABELS: Record<keyof FormValues, string> = {
  code: 'Code',
  category: 'Category',
  name: 'Name',
  venue: 'Venue',
  description: 'Description',
  startsAt: 'Date',
  price: 'Price',
  seatsAvailable: 'Seats',
};

const MAX_AMOUNT = 1_000_000;

/**
 * The API's rules, checked before sending so every mistake shows at once (the API still
 * has the final say, e.g. on a taken code). `dateChanged`: a past date only matters for a
 * new event or a changed date.
 */
function validate(values: FormValues, isCreate: boolean, dateChanged: boolean): Errors {
  const errors: Errors = {};
  if (!/^[A-Za-z0-9_-]{2,24}$/.test(values.code.trim())) {
    errors.code = '2-24 letters, digits, "-" or "_"';
  }
  if (!values.name.trim()) errors.name = 'Name is required';
  else if (values.name.trim().length > 120) errors.name = 'Name must be at most 120 characters';
  if (!values.venue.trim()) errors.venue = 'Venue is required';
  else if (values.venue.trim().length > 120) errors.venue = 'Venue must be at most 120 characters';
  if (values.description.trim().length > 2000) errors.description = 'Description must be at most 2000 characters';
  const startsAt = fromLocalInputValue(values.startsAt);
  if (!startsAt) errors.startsAt = 'Pick a date and time';
  else if ((isCreate || dateChanged) && new Date(startsAt).getTime() <= Date.now()) errors.startsAt = 'Event date must be in the future';
  const price = Number(values.price);
  if (values.price.trim() === '' || !Number.isFinite(price) || price < 0) errors.price = 'Enter a price of 0 or more';
  else if (price > MAX_AMOUNT) errors.price = 'Price must be at most 1,000,000';
  else if (Math.round(price * 100) !== price * 100 && Math.abs(Math.round(price * 100) - price * 100) > 1e-6) {
    errors.price = 'Price can have at most 2 decimal places';
  }
  if (isCreate) {
    const seats = Number(values.seatsAvailable);
    if (values.seatsAvailable.trim() === '' || !Number.isInteger(seats) || seats < 0) {
      errors.seatsAvailable = 'Enter a whole number of 0 or more';
    } else if (seats > MAX_AMOUNT) {
      errors.seatsAvailable = 'Seats must be at most 1,000,000';
    }
  }
  return errors;
}

/**
 * Create / edit form. On edit only the fields that changed are sent, and seats
 * can't be edited here (they change through "+ Seats" and bookings).
 */
export function EventForm({
  event,
  onSubmit,
  onCancel,
  onUncertain,
}: {
  event?: TicketEvent;
  onSubmit: (body: EventInput | EventDetailsInput) => Promise<void>;
  onCancel: () => void;
  /** Reloads the events, when we can't tell whether a new event was saved. */
  onUncertain?: () => unknown;
}) {
  const isCreate = !event;
  const [values, setValues] = useState<FormValues>(() => valuesFrom(event));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  // Closing with unsaved changes asks first; nothing closes while saving (TB-07).
  const [initial] = useState(() => valuesFrom(event));
  const dirty = (Object.keys(initial) as (keyof FormValues)[]).some((key) => values[key] !== initial[key]);
  const requestClose = useDialogGuard(submitting, dirty);

  // Editing a field clears its error, so several can be corrected before saving again.
  const set = (patch: Partial<FormValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    setErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(patch) as (keyof FormValues)[]) delete next[key];
      return next;
    });
  };

  function buildBody(): EventInput | EventDetailsInput {
    const full: EventInput = {
      code: values.code.trim(),
      category: values.category,
      name: values.name.trim(),
      venue: values.venue.trim(),
      description: values.description.trim(),
      startsAt: fromLocalInputValue(values.startsAt)!,
      price: Number(values.price),
      seatsAvailable: Number(values.seatsAvailable),
    };
    if (isCreate) return full;

    const original = valuesFrom(event);
    const changes: EventDetailsInput = {};
    if (values.code.trim().toUpperCase() !== original.code) changes.code = full.code;
    if (values.category !== original.category) changes.category = full.category;
    if (full.name !== original.name) changes.name = full.name;
    if (full.venue !== original.venue) changes.venue = full.venue;
    if (full.description !== original.description) changes.description = full.description;
    if (values.startsAt !== original.startsAt) changes.startsAt = full.startsAt;
    if (full.price !== event!.price) changes.price = full.price;
    return changes;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const found = validate(values, isCreate, !isCreate && values.startsAt !== valuesFrom(event).startsAt);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length) {
      focusFirstInvalid();
      return;
    }

    const body = buildBody();
    if (Object.keys(body).length === 0) {
      setFormError('Nothing has changed yet.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(body);
    } catch (err) {
      if (err instanceof ApiError && err.details.length && !err.outcomeUnknown) {
        // Every field the API complained about, together, under its field.
        const { fields, unmatched } = err.fieldErrorsFor(FIELD_LABELS);
        setErrors(fields as Errors);
        if (unmatched || Object.keys(fields).length === 0) setFormError(err.message);
        focusFirstInvalid();
      } else if (err instanceof ApiError && err.outcomeUnknown) {
        // Saving changes is safe to repeat; creating is protected by the unique event code.
        setFormError(
          isCreate
            ? `${err.message} We couldn't confirm the event was created. The list has been refreshed: check it before saving again (saving twice can't create a duplicate: the code would already be taken).`
            : `${err.message} Saving again is safe.`,
        );
        void onUncertain?.();
      } else {
        setFormError(errorMessage(err, "We couldn't save the event. Please try again."));
      }
      setSubmitting(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <p className="text-xs text-muted sm:col-span-2">
        Fields marked <span aria-hidden="true">*</span>
        <span className="sr-only">with an asterisk</span> are required.
      </p>
      <Field label="Code" htmlFor="code" error={errors.code} required>
        <input
          id="code"
          className="field-input font-mono uppercase"
          value={values.code}
          onChange={(e) => set({ code: e.target.value })}
          placeholder="ROCK-2030"
          maxLength={24}
        />
      </Field>
      <Field label="Category" htmlFor="category" error={errors.category} required>
        <select
          id="category"
          className="field-input"
          value={values.category}
          onChange={(e) => set({ category: e.target.value as Category })}
        >
          {CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {CATEGORY_STYLES[category].label}
            </option>
          ))}
        </select>
      </Field>
      <div className="sm:col-span-2">
        <Field label="Name" htmlFor="event-name" error={errors.name} required>
          <input id="event-name" className="field-input" value={values.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Venue" htmlFor="venue" error={errors.venue} required>
          <input id="venue" className="field-input" value={values.venue} maxLength={120} onChange={(e) => set({ venue: e.target.value })} />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Description" htmlFor="description" error={errors.description}>
          <textarea
            id="description"
            rows={3}
            maxLength={2000}
            className="field-input"
            value={values.description}
            onChange={(e) => set({ description: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Starts at" htmlFor="startsAt" error={errors.startsAt} required>
        <input
          id="startsAt"
          type="datetime-local"
          className="field-input"
          value={values.startsAt}
          onChange={(e) => set({ startsAt: e.target.value })}
        />
      </Field>
      <Field label="Price (₹)" htmlFor="price" error={errors.price} required>
        <input
          id="price"
          type="number"
          min={0}
          step="0.01"
          inputMode="decimal"
          className="field-input font-mono"
          value={values.price}
          onChange={(e) => set({ price: e.target.value })}
        />
      </Field>
      {isCreate && (
        <Field label="Seats" htmlFor="seatsAvailable" error={errors.seatsAvailable} required>
          <input
            id="seatsAvailable"
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            className="field-input font-mono"
            value={values.seatsAvailable}
            onChange={(e) => set({ seatsAvailable: e.target.value })}
          />
        </Field>
      )}

      {formError && (
        <div className="sm:col-span-2">
          <Alert>{formError}</Alert>
        </div>
      )}

      <div className="flex justify-end gap-2 sm:col-span-2">
        <button type="button" className="btn-secondary" onClick={requestClose ?? onCancel} disabled={submitting}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={submitting}>
          {submitting ? 'Saving…' : isCreate ? 'Create event' : 'Save changes'}
        </button>
      </div>
    </form>
  );
}
