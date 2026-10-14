import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { User } from 'firebase/auth';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { FirebaseSyncProvider } from '../FirebaseSyncProvider';
import type { AppUser, UserRole } from '../../types/auth';

const syncMocks = vi.hoisted(() => ({
  useFirebaseSync: vi.fn(() => 'synced'),
}));

vi.mock('../../hooks/useFirebaseSync', () => ({
  useFirebaseSync: syncMocks.useFirebaseSync,
}));

function appUser(role: UserRole): AppUser {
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

function authValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: { uid: 'user' } as User,
    appUser: appUser('admin'),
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

function renderWithAuth(value: AuthContextValue) {
  return render(
    <AuthContext.Provider value={value}>
      <FirebaseSyncProvider>
        <div>child</div>
      </FirebaseSyncProvider>
    </AuthContext.Provider>,
  );
}

describe('FirebaseSyncProvider', () => {
  beforeEach(() => {
    syncMocks.useFirebaseSync.mockClear();
    window.location.hash = '';
  });

  afterEach(() => {
    cleanup();
  });

  it('scopes scorekeeper sync writes to scoring-adjacent child paths with no deletes', () => {
    renderWithAuth(authValue({ appUser: appUser('scorekeeper') }));

    expect(syncMocks.useFirebaseSync).toHaveBeenCalledWith(expect.objectContaining({
      writableKeys: ['tournaments', 'matches', 'courts', 'scoreHistory'],
      childWriteKeys: ['tournaments', 'matches', 'courts', 'scoreHistory'],
      childDeleteKeys: [],
      readOnly: false,
    }));
  });

  it('lets editors sync operations data and announcements but not tournament deletes', () => {
    renderWithAuth(authValue({ appUser: appUser('editor') }));

    expect(syncMocks.useFirebaseSync).toHaveBeenCalledWith(expect.objectContaining({
      writableKeys: ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'],
      childWriteKeys: ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'],
      childDeleteKeys: ['pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'],
      readOnly: false,
      replacePublicSnapshots: false,
    }));
  });

  it('uses full child-scoped sync for owners and admins', () => {
    renderWithAuth(authValue({ appUser: appUser('owner') }));

    expect(syncMocks.useFirebaseSync).toHaveBeenCalledWith(expect.objectContaining({
      writableKeys: undefined,
      childWriteKeys: ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'],
      childDeleteKeys: ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'],
      replacePublicSnapshots: true,
    }));
  });

  it('keeps a signed-in user without a role document read-only', () => {
    renderWithAuth(authValue({ appUser: null }));
    expect(syncMocks.useFirebaseSync).toHaveBeenCalledWith(expect.objectContaining({ readOnly: true, childWriteKeys: [] }));
  });

  it('opens authenticated viewers in read-only mode', () => {
    renderWithAuth(authValue({ appUser: appUser('viewer') }));

    expect(syncMocks.useFirebaseSync).toHaveBeenCalledWith(expect.objectContaining({
      readOnly: true,
    }));
  });

  it('uses public snapshot reads for unauthenticated spectator routes', () => {
    window.location.hash = '#/tournament/t1/scoreboard';
    renderWithAuth(authValue({ user: null, appUser: null }));

    expect(syncMocks.useFirebaseSync).toHaveBeenCalledWith(expect.objectContaining({
      readOnly: true,
      publicTournamentId: 't1',
    }));
  });
});
