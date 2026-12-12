import { useEffect, useRef, type ReactNode } from 'react';
import { useToast } from '../components/Toast';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from './AuthContext';

/**
 * Guards a route: logged-out visitors go to /login (and come back afterwards);
 * with `admin`, customers are sent to the events dashboard.
 */
export function RequireAuth({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const { user } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (admin && user.role !== 'admin') {
    return <AdminOnly />;
  }
  return <>{children}</>;
}

/**
 * A customer on an admin page, e.g. after their admin rights were removed (picked up by the
 * session re-check): back to the events, with a note. The server refuses admin actions anyway.
 */
function AdminOnly() {
  const { notify } = useToast();
  const told = useRef(false);
  useEffect(() => {
    if (told.current) return;
    told.current = true;
    notify('That page is for admins only. Your account does not have admin access.');
  }, [notify]);
  return <Navigate to="/" replace />;
}
