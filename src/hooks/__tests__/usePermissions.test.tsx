import { describe, expect, it } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePermissions } from '../usePermissions';
import { authWrapper, authValueForRole } from '../../test/authHarness';
import { AuthContext } from '../../components/AuthContext';
import { canManagePaymentsFor, normalizeUserRole, ROLE_PERMISSIONS, type UserRole } from '../../types/auth';
import type { ReactNode } from 'react';

type Flag = Exclude<keyof (typeof ROLE_PERMISSIONS)['owner'], 'label' | 'emoji' | 'description'>;

/** The agreed role x action matrix. Anything not listed for a role is false. */
const ALLOWED: Record<UserRole, Flag[]> = {
  owner: ['canCreateTournament', 'canDeleteTournament', 'canEditSettings', 'canManageTeams', 'canEditScores', 'canManageGroups', 'canManageKnockout', 'canManageCourts', 'canManageUsers', 'canPostAnnouncements', 'canManagePayments', 'canViewPayments', 'canViewTournament', 'canShareTournament'],
  admin: ['canCreateTournament', 'canDeleteTournament', 'canEditSettings', 'canManageTeams', 'canEditScores', 'canManageGroups', 'canManageKnockout', 'canManageCourts', 'canPostAnnouncements', 'canManagePayments', 'canViewPayments', 'canViewTournament', 'canShareTournament'],
  // Editors run the event end to end but never touch users, tournament lifecycle/settings or payments.
  editor: ['canManageTeams', 'canEditScores', 'canManageGroups', 'canManageKnockout', 'canManageCourts', 'canPostAnnouncements', 'canViewTournament', 'canShareTournament'],
  scorekeeper: ['canEditScores', 'canViewTournament'],
  viewer: ['canViewTournament'],
};

const FLAGS = Object.keys(ROLE_PERMISSIONS.owner).filter((key) => !['label', 'emoji', 'description'].includes(key)) as Flag[];

describe('role permission matrix', () => {
  it.each(Object.keys(ALLOWED) as UserRole[])('%s gets exactly the agreed permissions', (role) => {
    const { result } = renderHook(() => usePermissions(), { wrapper: authWrapper(role) });
    FLAGS.forEach((flag) => {
      expect(result.current[flag], `${role}.${flag}`).toBe(ALLOWED[role].includes(flag));
    });
    expect(result.current.role).toBe(role);
  });

  it('only owner and admin can see or manage payments (single source of truth)', () => {
    (Object.keys(ROLE_PERMISSIONS) as UserRole[]).forEach((role) => {
      const expected = role === 'owner' || role === 'admin';
      expect(canManagePaymentsFor(role)).toBe(expected);
      expect(ROLE_PERMISSIONS[role].canManagePayments).toBe(expected);
      expect(ROLE_PERMISSIONS[role].canViewPayments).toBe(expected);
    });
    expect(canManagePaymentsFor(null)).toBe(false);
    expect(canManagePaymentsFor(undefined)).toBe(false);
  });

  it('treats Firebase admin + isOwner as owner, so it keeps payment access', () => {
    expect(normalizeUserRole('admin', true)).toBe('owner');
    expect(canManagePaymentsFor(normalizeUserRole('admin', true))).toBe(true);
    expect(canManagePaymentsFor(normalizeUserRole('editor', false))).toBe(false);
    expect(canManagePaymentsFor(normalizeUserRole('nonsense'))).toBe(false);
  });

  it('gives signed-out and loading sessions viewer permissions only', () => {
    const signedOut = renderHook(() => usePermissions(), { wrapper: authWrapper(null) });
    expect(signedOut.result.current.canEditScores).toBe(false);
    expect(signedOut.result.current.canManagePayments).toBe(false);
    const loadingWrapper = ({ children }: { children: ReactNode }) => (
      <AuthContext.Provider value={authValueForRole('admin', { loading: true })}>{children}</AuthContext.Provider>
    );
    const loading = renderHook(() => usePermissions(), { wrapper: loadingWrapper });
    expect(loading.result.current.canManagePayments).toBe(false);
    expect(loading.result.current.isLoading).toBe(true);
  });

  it('local mode (Firebase not configured) is full access', () => {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AuthContext.Provider value={authValueForRole(null, { isConfigured: false })}>{children}</AuthContext.Provider>
    );
    const { result } = renderHook(() => usePermissions(), { wrapper });
    expect(result.current.canManagePayments).toBe(true);
    expect(result.current.canEditScores).toBe(true);
  });
});
