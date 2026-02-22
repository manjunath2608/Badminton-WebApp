import { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from './AuthProvider';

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
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-primary-200 dark:border-primary-800 border-t-primary-600 dark:border-t-primary-400 rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading...</p>
        </div>
      </div>
    );
  }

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
