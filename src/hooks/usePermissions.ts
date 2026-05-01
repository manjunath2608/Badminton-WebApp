import { useAuth } from '../components/AuthContext';
import { ROLE_PERMISSIONS } from '../types/auth';

/**
 * Hook to check current user's permissions based on their role.
 * Returns the full permission set + convenient boolean checks.
 */
export function usePermissions() {
  const { appUser, user, loading, isConfigured } = useAuth();

  // If Firebase is not configured, grant full access (local-only mode)
  if (!isConfigured) {
    return {
      ...ROLE_PERMISSIONS.owner,
      role: 'owner' as const,
      isAuthenticated: true,
      isLoading: false,
      isLocalMode: true,
    };
  }

  if (loading) {
    return {
      ...ROLE_PERMISSIONS.viewer,
      role: 'viewer' as const,
      isAuthenticated: false,
      isLoading: true,
      isLocalMode: false,
    };
  }

  if (!user || !appUser) {
    return {
      ...ROLE_PERMISSIONS.viewer,
      role: 'viewer' as const,
      isAuthenticated: false,
      isLoading: false,
      isLocalMode: false,
    };
  }

  const perms = ROLE_PERMISSIONS[appUser.role] ?? ROLE_PERMISSIONS.viewer;

  return {
    ...perms,
    role: appUser.role,
    isAuthenticated: true,
    isLoading: false,
    isLocalMode: false,
  };
}
