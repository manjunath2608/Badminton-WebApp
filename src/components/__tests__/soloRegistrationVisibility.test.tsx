import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { RegistrationRequestsPanel } from '../RegistrationRequestsPanel';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { useToastStore } from '../../stores/toastStore';
import { runAutoAccept } from '../../utils/registrationAutoAccept';
import type { Tournament } from '../../types';
import type { RegistrationRequest } from '../../types/registrationRequest';

/**
 * Regression: an organizer registered as a SINGLE player from the public page. The form showed
 * success but the organizer could not find the player. The request is stored under the category
 * (child) tournament id that the organizer UI subscribes to; the bug was presentation: pending
 * solo players were filtered out of the default "Requests" view (count 0, "No pending requests"),
 * so they were only visible behind the second "Looking for a partner" toggle.
 */

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn((..._args: unknown[]) => () => {}),
  uuid: vi.fn(() => 'solo-req-1'),
}));
vi.mock('../../lib/firebase', () => ({ getFirebaseDatabase: vi.fn(() => mocks.db) }));
vi.mock('firebase/database', () => ({
  ref: mocks.ref, set: mocks.set, update: mocks.update, onValue: mocks.onValue, off: vi.fn(),
}));
vi.mock('uuid', () => ({ v4: mocks.uuid }));

function auth(): AuthContextValue {
  return {
    user: { uid: 'org', email: 'o@example.com', displayName: 'Org' } as AuthContextValue['user'],
    appUser: { uid: 'org', email: 'o@example.com', displayName: 'Org', photoURL: null, phoneNumber: null, role: 'owner', isOwner: true, createdAt: '', lastLoginAt: '' },
    loading: false, signInWithGoogle: async () => {}, signInWithEmail: async () => {}, signUpWithEmail: async () => {},
    signOut: async () => {}, isConfigured: true, error: null, clearError: () => {},
  };
}

function tournament(id: string, overrides: Partial<Tournament>): Tournament {
  return {
    id, name: id, status: 'registration', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1,
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

function setup(autoAccept: boolean) {
  useTournamentStore.setState({
    tournaments: {
      root: tournament('root', { name: 'Open 2026', tournyStyleEnabled: true, childTournamentIds: ['cat-1', 'cat-2'], autoAcceptRegistrations: autoAccept }),
      'cat-1': tournament('cat-1', { parentTournamentId: 'root', categoryLabel: "Men's Doubles" }),
      'cat-2': tournament('cat-2', { parentTournamentId: 'root', categoryLabel: 'Mixed' }),
    },
  });
}

async function submitSolo() {
  mocks.set.mockResolvedValue(undefined);
  const result = await useRegistrationRequestStore.getState().submitSoloRegistrationRequest({
    tournamentId: 'cat-2',
    player: { name: 'Anna Svensson', whatsapp: '070-123 45 67', email: 'anna@example.com' },
    paymentStatus: 'unpaid',
    publicConsent: true,
  });
  expect(result).toEqual({ ok: true, id: 'solo-req-1' });
  const [refArg, written] = mocks.set.mock.calls[0] as [{ path: string }, RegistrationRequest];
  // The write path is exactly the category the visitor chose: registrationRequests/{categoryId}/{id}.
  expect(refArg.path).toBe('registrationRequests/cat-2/solo-req-1');
  // The organizer's subscription delivers that snapshot back.
  useRegistrationRequestStore.getState().setRequestsForTournament('cat-2', { [written.id]: written });
  return written;
}

function renderPanel() {
  return render(
    <AuthContext.Provider value={auth()}>
      <RegistrationRequestsPanel
        tournamentId="cat-1"
        categories={[{ id: 'cat-1', label: "Men's Doubles" }, { id: 'cat-2', label: 'Mixed' }]}
        publicRegistrationTournamentId="root"
        canManageTeams
      />
    </AuthContext.Provider>
  );
}

describe('solo registration reaches the organizer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.uuid.mockReturnValue('solo-req-1');
    useRegistrationRequestStore.setState({ requests: {}, loadedTournamentIds: {} });
    usePairStore.setState({ pairs: {} });
    useToastStore.setState({ toasts: [] });
  });
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {} });
  });

  it('the organizer panel subscribes to the path the solo request is written to', async () => {
    setup(true);
    renderPanel();
    const subscribed = mocks.onValue.mock.calls.map((call) => (call[0] as { path: string }).path).sort();
    expect(subscribed).toEqual(['registrationRequests/cat-1', 'registrationRequests/cat-2']);
  });

  it.each([true, false])('a pending solo request is listed immediately in the default view and counted per category (auto-accept %s)', async (autoAccept) => {
    setup(autoAccept);
    await submitSolo();
    renderPanel();

    const card = await screen.findByTestId('pending-partner-request');
    expect(card.textContent).toContain('Looking for a partner');
    expect(card.textContent).toContain('Anna Svensson');
    expect(within(card).getByText('Mixed')).toBeTruthy();
    // Requests tab count and the category chip both include the solo player.
    expect(screen.getByRole('button', { name: /Requests/ }).textContent).toContain('1');
    expect(screen.getByRole('button', { name: /Mixed\s*1/ })).toBeTruthy();
    expect(screen.queryByText('No pending requests')).toBeNull();
  });

  it('with auto-accept on, an open organizer client moves the solo player to the waiting list and the partner view shows them', async () => {
    setup(true);
    await submitSolo();
    mocks.update.mockResolvedValue(undefined);
    const notices: string[] = [];
    const result = await runAutoAccept(new Set(['root', 'cat-1', 'cat-2']), 'auto:org', {
      getPairs: () => usePairStore.getState().pairs,
      addPair: (input) => usePairStore.getState().addPair(input),
      approveRequest: (tid, rid, by) => useRegistrationRequestStore.getState().approveRegistrationRequest(tid, rid, by),
      getTournaments: () => useTournamentStore.getState().tournaments,
      getRequests: () => useRegistrationRequestStore.getState().requests,
      notify: ({ message }) => notices.push(message),
    }, new Set());
    expect(result.accepted).toEqual(['solo-req-1']);
    expect(notices[0]).toContain('New player looking for a partner: Anna Svensson (Mixed)');

    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Looking for a partner/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mixed/ }));
    const players = await screen.findAllByTestId('unpaired-player');
    expect(within(players[0]).getByText('Waiting for a partner')).toBeTruthy();
    expect(screen.getByTestId('partner-tab-count').textContent).toContain('1');
  });

  it('with auto-accept off the solo player stays pending and visible in the partner view as new', async () => {
    setup(false);
    await submitSolo();
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /Looking for a partner/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mixed/ }));
    const players = await screen.findAllByTestId('unpaired-player');
    expect(within(players[0]).getByText('New, not yet accepted')).toBeTruthy();
  });

  it('the Open button on the default-view card jumps to the partner view of that category', async () => {
    setup(false);
    await submitSolo();
    renderPanel();
    fireEvent.click(within(await screen.findByTestId('pending-partner-request')).getByRole('button', { name: /Open/ }));
    await waitFor(() => expect(screen.getByTestId('partner-matching')).toBeTruthy());
  });

  it('team registrations are unaffected: a pending team still shows its Approve button and counts once', async () => {
    setup(false);
    useRegistrationRequestStore.getState().setRequestsForTournament('cat-1', {
      t1: {
        id: 't1', tournamentId: 'cat-1', type: 'team_registration', status: 'pending', teamName: 'A / B',
        player1: { name: 'A', phone: '+46700000001' }, player2: { name: 'B', phone: '+46700000002' },
        requester: { name: 'A', phone: '+46700000001' }, paymentStatus: 'paid',
        createdAt: '2026-05-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z',
      } as RegistrationRequest,
    });
    renderPanel();
    expect(await screen.findByRole('button', { name: /Approve/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Requests/ }).textContent).toContain('1');
    expect(screen.queryByTestId('pending-partner-request')).toBeNull();
  });
});
