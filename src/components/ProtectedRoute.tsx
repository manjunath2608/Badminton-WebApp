import { WorkspaceLoading } from './WorkspaceLoading';
import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from './AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
}

/**
 * Route wrapper that redirects to /login if user is not authenticated.
 * If Firebase is not configured, allows access (local-only mode).
 */
export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading, isConfigured } = useAuth();

  // Local-only mode — no auth required
  if (!isConfigured) return <>{children}</>;

  // Still loading auth state
  if (loading) return <WorkspaceLoading />;

  // Not logged in
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

/**
 * Inline permission check component.
 * Hides children if user lacks the specified permission.
 */
export function RequirePermission({
  check,
  children,
  fallback = null,
}: {
  check: boolean;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  return check ? <>{children}</> : <>{fallback}</>;
}
