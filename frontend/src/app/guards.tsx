import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { getStoredSession, type StaffRole } from '@/lib/auth';

export function RoleGuard({
  allowed,
  children,
}: {
  allowed: StaffRole[];
  children: ReactNode;
}) {
  const session = getStoredSession();
  if (!session) {
    return <Navigate to="/login" replace />;
  }
  if (!allowed.includes(session.role)) {
    return <Navigate to="/unauthorized" replace />;
  }
  return <>{children}</>;
}
