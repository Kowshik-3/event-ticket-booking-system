import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { session, type SessionNotice } from '../auth/session';
import { Alert, Field, Logo, SkipLink } from '../components/ui';
import { useDocumentTitle, useFocusFirstInvalid } from '../lib/hooks';

type Mode = 'login' | 'register';

interface FormErrors {
  name?: string;
  email?: string;
  password?: string;
}

function validate(mode: Mode, name: string, email: string, password: string): FormErrors {
  const errors: FormErrors = {};
  if (mode === 'register' && !name.trim()) errors.name = 'Please tell us your name';
  if (mode === 'register' && name.trim().length > 80) errors.name = 'Name must be at most 80 characters';
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = 'Enter a valid email address';
  else if (email.trim().length > 254) errors.email = 'Email must be at most 254 characters';
  if (mode === 'register' && password.length < 8) errors.password = 'Password must be at least 8 characters';
  if (mode === 'register' && password.length > 128) errors.password = 'Password must be at most 128 characters';
  if (mode === 'login' && !password) errors.password = 'Enter your password';
  return errors;
}

const SESSION_NOTICES: Record<SessionNotice, string> = {
  expired: 'Your session has ended: it expired or was signed out on the server. Please log in again.',
  'other-tab': 'You were logged out in another tab.',
};

const FIELD_LABELS = { name: 'Name', email: 'Email', password: 'Password' };

/** Shared login / register screen. */
export function AuthPage({ mode }: { mode: Mode }) {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/';

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<FormErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const focusFirstInvalid = useFocusFirstInvalid(formRef);
  const clearFieldError = (field: keyof FormErrors) =>
    setFieldErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  // Why the last session ended (expired, revoked, or logged out in another tab), shown once.
  const [notice] = useState<SessionNotice | null>(() => session.notice());
  useEffect(() => session.dismissNotice(), []);
  useDocumentTitle(mode === 'register' ? 'Create an account' : 'Log in');

  if (user) return <Navigate to={from} replace />;

  const isRegister = mode === 'register';

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors = validate(mode, name, email, password);
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length) {
      focusFirstInvalid();
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) await register(name.trim(), email.trim(), password);
      else await login(email.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.details.length && !err.outcomeUnknown) {
        const { fields, unmatched } = err.fieldErrorsFor(FIELD_LABELS);
        setFieldErrors(fields);
        if (unmatched || Object.keys(fields).length === 0) setFormError(err.message);
        focusFirstInvalid();
      } else {
        setFormError(errorMessage(err));
      }
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <SkipLink />
      <aside className="relative hidden overflow-hidden bg-ink p-12 text-card lg:flex lg:flex-col lg:justify-between">
        <Logo light />
        <div>
          <p className="kicker mb-4 text-accent-light">Admit one</p>
          <p className="font-display text-6xl leading-[1.05] font-semibold">Good seats go first.</p>
          <p className="mt-4 max-w-sm text-card/70">
            Concerts, conferences, matches and more. See what's on, check the seats left and book in a couple of
            clicks.
          </p>
        </div>
        {/* TB-28: placed relative to the panel (the last one pinned to its right edge), so
            nothing is cut off at 1024px and the layout scales up to wide screens. */}
        <div className="relative h-44 w-full max-w-xl" aria-hidden="true" data-testid="login-artwork">
          {[
            { text: 'ROW F · SEAT 12', className: 'left-0 top-10 -rotate-6 bg-accent text-white' },
            { text: 'ADMIT ONE', className: 'left-[36%] top-0 rotate-3 bg-card text-ink' },
            { text: 'GATE 3 · 7:30 PM', className: 'right-1 top-24 -rotate-2 bg-amber-300 text-ink' },
          ].map((ticket) => (
            <span
              key={ticket.text}
              className={`absolute rounded-md border-2 whitespace-nowrap border-dashed border-ink/30 px-3 py-2 font-mono text-xs font-semibold tracking-widest shadow-lg xl:px-4 xl:text-sm ${ticket.className}`}
            >
              {ticket.text}
            </span>
          ))}
        </div>
      </aside>

      <main id="main" tabIndex={-1} className="flex items-center justify-center px-4 py-12 focus:outline-none sm:px-8">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>
          <p className="kicker">{isRegister ? 'New here' : 'Welcome back'}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold">{isRegister ? 'Create an account' : 'Log in'}</h1>
          <p className="mt-1 text-sm text-muted">
            {isRegister ? 'It takes less than a minute.' : 'Pick up where you left off.'}
          </p>

          {notice && !isRegister && (
            <p role="status" className="mt-4 rounded-md border border-line bg-paper px-3 py-2 text-sm">
              {SESSION_NOTICES[notice]}
            </p>
          )}
          <form ref={formRef} onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
            {isRegister && (
              <Field label="Name" htmlFor="name" error={fieldErrors.name} required>
                <input
                  id="name"
                  className="field-input"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearFieldError('name');
                  }}
                />
              </Field>
            )}
            <Field label="Email" htmlFor="email" error={fieldErrors.email} required>
              <input
                id="email"
                type="email"
                className="field-input"
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  clearFieldError('email');
                }}
              />
            </Field>
            <Field label="Password" htmlFor="password" error={fieldErrors.password} required>
              <input
                id="password"
                type="password"
                className="field-input"
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  clearFieldError('password');
                }}
              />
            </Field>

            {formError && <Alert>{formError}</Alert>}

            <button type="submit" className="btn-primary mt-2 py-2.5" disabled={submitting}>
              {submitting ? 'One moment…' : isRegister ? 'Create account' : 'Log in'}
            </button>
          </form>

          <p className="mt-6 text-sm text-muted">
            {isRegister ? 'Already have an account? ' : 'New to Ticketbooth? '}
            <Link to={isRegister ? '/login' : '/register'} state={location.state} className="btn-link">
              {isRegister ? 'Log in' : 'Create an account'}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
