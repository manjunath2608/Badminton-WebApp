import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { RegistrationRequestsPanel } from '../RegistrationRequestsPanel';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useToastStore } from '../../stores/toastStore';
import type { RegistrationRequest } from '../../types';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn(() => () => {}),
}));

vi.mock('../../lib/firebase', () => ({
  getFirebaseDatabase: vi.fn(() => mocks.db),
}));

vi.mock('firebase/database', () => ({
  ref: mocks.ref,
  set: mocks.set,
  update: mocks.update,
  onValue: mocks.onValue,
}));

function authValue(): AuthContextValue {
  return {
    user: { uid: 'editor-user', email: 'editor@example.com', displayName: 'Editor' } as AuthContextValue['user'],
    appUser: {
      uid: 'editor-user',
      email: 'editor@example.com',
      displayName: 'Editor',
      photoURL: null,
      phoneNumber: null,
      role: 'editor',
      isOwner: false,
      createdAt: '2026-05-01T10:00:00.000Z',
      lastLoginAt: '2026-05-01T10:00:00.000Z',
    },
    loading: false,
    signInWithGoogle: async () => {},
    signInWithEmail: async () => {},
    signUpWithEmail: async () => {},
    signOut: async () => {},
    isConfigured: true,
    error: null,
    clearError: () => {},
  };
}

function pendingTeamRequest(): RegistrationRequest {
  return {
    id: 'request-1',
    tournamentId: 'tournament-1',
    type: 'team_registration',
    status: 'pending',
    teamName: 'Public Team',
    player1: { name: 'Alice', email: 'alice@example.com' },
    player2: { name: 'Bob', phone: '+46700000001' },
    requester: { name: 'Alice', email: 'alice@example.com' },
    skillLevel: 'intermediate',
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-01T10:00:00.000Z',
  };
}

function renderPanel() {
  return render(
    <AuthContext.Provider value={authValue()}>
      <RegistrationRequestsPanel
        tournamentId="tournament-1"
        pairs={Object.values(usePairStore.getState().pairs)}
        canManageTeams
      />
    </AuthContext.Provider>
  );
}

describe('RegistrationRequestsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue(undefined);
    usePairStore.setState({ pairs: {} });
    useRegistrationRequestStore.setState({ requests: { 'request-1': pendingTeamRequest() } });
    useToastStore.setState({ toasts: [] });
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('approves a team request into the pair store and resolves the request', async () => {
    renderPanel();

    fireEvent.click(screen.getByRole('button', { name: /Approve/i }));

    await waitFor(() => {
      expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1);
    });

    const pair = Object.values(usePairStore.getState().pairs)[0];
    expect(pair).toMatchObject({
      tournamentId: 'tournament-1',
      teamName: 'Public Team',
      skillLevel: 'intermediate',
      player1: { name: 'Alice', email: 'alice@example.com' },
      player2: { name: 'Bob', phone: '+46700000001' },
    });
    expect(mocks.update).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      status: 'approved',
      resolvedBy: 'editor-user',
    }));
    expect(useRegistrationRequestStore.getState().requests['request-1'].status).toBe('approved');
  });
});
