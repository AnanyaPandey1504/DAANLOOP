import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import type { StaffRole } from '@/lib/auth';
import { authProvider } from '@/lib/auth-provider';

export function RoleGuard({
  allowed,
  children,
}: {
  allowed: StaffRole[];
  children: ReactNode;
}) {
  const session = authProvider.getSession();
  if (!session) {
    return <Navigate to={'/login?role=' + allowed[0].toLowerCase()} replace />;
  }
  if (!allowed.includes(session.role)) {
    return <Navigate to="/unauthorized" replace />;
  }
  return <>{children}</>;
}
