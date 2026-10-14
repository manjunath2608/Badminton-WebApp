import type { ReactNode } from 'react';
import { vi } from 'vitest';
import type { User } from 'firebase/auth';
import { AuthContext, type AuthContextValue } from '../components/AuthContext';
import type { AppUser, UserRole } from '../types/auth';

/** A signed-in user with the given role (Firebase configured, so permissions come from the role). */
export function appUserWithRole(role: UserRole): AppUser {
  return {
    uid: `${role}-user`,
    email: `${role}@example.com`,
    displayName: role,
    photoURL: null,
    phoneNumber: null,
    role,
    isOwner: role === 'owner',
    createdAt: '2026-05-02T08:00:00.000Z',
    lastLoginAt: '2026-05-02T08:00:00.000Z',
  };
}

export function authValueForRole(role: UserRole | null, overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: role ? ({ uid: `${role}-user` } as User) : null,
    appUser: role ? appUserWithRole(role) : null,
    loading: false,
    signInWithGoogle: vi.fn(),
    signInWithEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
    signOut: vi.fn(),
    isConfigured: true,
    error: null,
    clearError: vi.fn(),
    ...overrides,
  };
}

/** Wrap UI so `usePermissions()` sees `role`. Use as the `wrapper` option of testing-library's render. */
export function authWrapper(role: UserRole | null) {
  const value = authValueForRole(role);
  return function AuthWrapper({ children }: { children: ReactNode }) {
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
  };
}
