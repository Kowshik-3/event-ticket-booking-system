import { Link } from 'react-router';
import { Logo } from '../components/ui';
import { useDocumentTitle } from '../lib/hooks';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <main id="main" className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <Logo />
      <p className="kicker mt-6">Error 404</p>
      <h1 className="font-display text-4xl font-semibold">This seat doesn't exist.</h1>
      <p className="max-w-sm text-muted">The page you were looking for isn't here. It may have moved, or the link is wrong.</p>
      <Link to="/" className="btn-primary mt-2">
        Back to events
      </Link>
    </main>
  );
}
