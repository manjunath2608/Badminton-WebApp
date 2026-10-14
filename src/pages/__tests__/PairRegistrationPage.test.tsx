import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { PairRegistrationPage } from '../PairRegistrationPage';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { AuthContext, type AuthContextValue } from '../../components/AuthContext';
import type { Pair, Tournament } from '../../types';
import type { UserRole } from '../../types/auth';

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  const now = '2026-05-01T10:00:00.000Z';
  return {
    id: 'tournament-1',
    name: 'Spring Cup',
    date: '2026-05-02',
    startsAt: '2026-05-02T09:00:00',
    endsAt: '2026-05-02T17:00:00',
    venue: 'Main Hall',
    numberOfCourts: 3,
    status: 'registration',
    format: 'pool_to_bracket',
    settings: {
      pointsPerSet: 21,
      numberOfSets: 3,
      deuceRule: 'standard',
      pairsAdvancingPerGroup: 1,
      thirdPlacePlayoff: true,
      numberOfGroups: 2,
      knockoutFormat: 'bracket',
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makePair(overrides: Partial<Pair> = {}): Pair {
  const now = '2026-05-01T10:00:00.000Z';
  return {
    id: 'pair-1',
    teamName: 'Team One',
    player1: { id: 'player-1', name: 'Player One' },
    player2: { id: 'player-2', name: 'Player Two' },
    tournamentId: 'tournament-1',
    isActive: true,
    createdAt: now,
    ...overrides,
  };
}

function authForRole(role: UserRole): AuthContextValue {
  return {
    user: { uid: `${role}-user`, email: `${role}@example.com`, displayName: role } as AuthContextValue['user'],
    appUser: {
      uid: `${role}-user`,
      email: `${role}@example.com`,
      displayName: role,
      photoURL: null,
      phoneNumber: null,
      role,
      isOwner: role === 'owner',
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

function renderRegistrationPage(tournament: Tournament, role?: UserRole) {
  useTournamentStore.setState({
    tournaments: { [tournament.id]: tournament },
    activeTournamentId: tournament.id,
  });

  const page = (
    <MemoryRouter initialEntries={[`/tournament/${tournament.id}/registration`]}>
      <Routes>
        <Route path="/tournament/:id/registration" element={<PairRegistrationPage />} />
        <Route path="/tournament/:id/groups" element={<div>Groups Route</div>} />
        <Route path="/tournament/:id/knockout" element={<div>Knockout Route</div>} />
      </Routes>
    </MemoryRouter>
  );

  return render(
    role ? (
      <AuthContext.Provider value={authForRole(role)}>
        {page}
      </AuthContext.Provider>
    ) : page,
  );
}

describe('PairRegistrationPage', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useCourtStore.setState({ courts: {} });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    localStorage.clear();
  });

  it('blocks parent-level pair entry for Tourny Style until categories are configured', () => {
    renderRegistrationPage(makeTournament({ eventMode: 'tourny_style' }));

    expect(screen.getByText('Configure categories before registration')).toBeTruthy();
    expect(screen.getByText(/needs at least one active category lane/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Configure Categories/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Add Pair/i })).toBeNull();
  });

  it('hides team-management controls from viewers in the regular registration flow', () => {
    const tournament = makeTournament();
    usePairStore.setState({
      pairs: {
        p1: makePair({ id: 'p1', tournamentId: tournament.id, teamName: 'Alpha' }),
        p2: makePair({ id: 'p2', tournamentId: tournament.id, teamName: 'Bravo' }),
        p3: makePair({ id: 'p3', tournamentId: tournament.id, teamName: 'Charlie' }),
        p4: makePair({ id: 'p4', tournamentId: tournament.id, teamName: 'Delta' }),
      },
    });

    renderRegistrationPage(tournament, 'viewer');

    expect(screen.getByText('Registered Pairs')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Add Pair/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Check in/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Auto Seed/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Shuffle/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /Proceed to Group Stage/i })).toBeNull();
    expect(screen.queryByLabelText(/Edit pair/i)).toBeNull();
    expect(screen.queryByLabelText(/Remove pair/i)).toBeNull();
  });

  it.each(['owner', 'admin'] as const)('gives %s an inline payment control and a summary', (role) => {
    const tournament = makeTournament();
    usePairStore.setState({
      pairs: { p1: makePair({ id: 'p1', tournamentId: tournament.id, teamName: 'Alpha', paymentStatus: 'paid' }) },
    });
    renderRegistrationPage(tournament, role);
    expect(screen.getByRole('radiogroup', { name: 'Payment for Alpha' })).toBeTruthy();
    expect(screen.getByText('Payments')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Unpaid only/ }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Confirm payment for Alpha' }));
    expect(usePairStore.getState().pairs.p1.paymentConfirmed).toBe(true);
  });

  it.each(['editor', 'scorekeeper', 'viewer'] as const)('shows %s no payment information at all', (role) => {
    const tournament = makeTournament();
    usePairStore.setState({
      pairs: { p1: makePair({ id: 'p1', tournamentId: tournament.id, teamName: 'Alpha', paymentStatus: 'paid' }) },
    });
    renderRegistrationPage(tournament, role);
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByTestId('payment-control')).toBeNull();
    expect(screen.queryByText('Payments')).toBeNull();
    expect(screen.queryByRole('button', { name: /Unpaid only/ })).toBeNull();
    expect(screen.queryByText(/SEK|Reported paid|Unpaid/)).toBeNull();
  });

  it('lets editors manage teams and proceed to groups', () => {
    const tournament = makeTournament();
    usePairStore.setState({
      pairs: {
        p1: makePair({ id: 'p1', tournamentId: tournament.id, teamName: 'Alpha' }),
        p2: makePair({ id: 'p2', tournamentId: tournament.id, teamName: 'Bravo' }),
        p3: makePair({ id: 'p3', tournamentId: tournament.id, teamName: 'Charlie' }),
        p4: makePair({ id: 'p4', tournamentId: tournament.id, teamName: 'Delta' }),
      },
    });

    renderRegistrationPage(tournament, 'editor');

    expect(screen.getByRole('button', { name: /Add Pair/i })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Check in/i }).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: /Auto Seed/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Shuffle/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Proceed to Group Stage/i })).toBeTruthy();
  });

  it('lets small three-team pool-to-bracket events proceed to groups', () => {
    const tournament = makeTournament();
    usePairStore.setState({
      pairs: {
        p1: makePair({ id: 'p1', tournamentId: tournament.id, teamName: 'Alpha' }),
        p2: makePair({ id: 'p2', tournamentId: tournament.id, teamName: 'Bravo' }),
        p3: makePair({ id: 'p3', tournamentId: tournament.id, teamName: 'Charlie' }),
      },
    });

    renderRegistrationPage(tournament, 'editor');

    fireEvent.click(screen.getByRole('button', { name: /Proceed to Group Stage/i }));

    expect(useTournamentStore.getState().tournaments[tournament.id].status).toBe('group_stage');
    expect(screen.getByText('Groups Route')).toBeTruthy();
  });

  it('does not remove teams that are already referenced by generated groups', () => {
    const tournament = makeTournament();
    usePairStore.setState({
      pairs: {
        p1: makePair({ id: 'p1', tournamentId: tournament.id, teamName: 'Alpha' }),
        p2: makePair({ id: 'p2', tournamentId: tournament.id, teamName: 'Bravo' }),
        p3: makePair({ id: 'p3', tournamentId: tournament.id, teamName: 'Charlie' }),
      },
    });
    useGroupStore.setState({
      groups: {
        g1: {
          id: 'g1',
          tournamentId: tournament.id,
          name: 'A',
          pairIds: ['p1', 'p2', 'p3'],
          matchIds: [],
          createdAt: '2026-05-01T10:00:00.000Z',
        },
      },
    });

    renderRegistrationPage(tournament, 'editor');

    fireEvent.click(screen.getByLabelText(/Remove pair Alpha/i));
    fireEvent.click(screen.getByRole('button', { name: /Keep Pair/i }));

    expect(usePairStore.getState().pairs.p1).toBeDefined();
  });

  it('lets editors advance single-elimination tournaments directly to knockout with two teams', () => {
    const tournament = makeTournament({ format: 'single_elimination' });
    usePairStore.setState({
      pairs: {
        p1: makePair({ id: 'p1', tournamentId: tournament.id, teamName: 'Alpha' }),
        p2: makePair({ id: 'p2', tournamentId: tournament.id, teamName: 'Bravo' }),
      },
    });

    renderRegistrationPage(tournament, 'editor');

    expect(screen.queryByRole('button', { name: /Proceed to Group Stage/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Proceed to Knockout/i }));

    expect(useTournamentStore.getState().tournaments[tournament.id].status).toBe('knockout');
    expect(screen.getByText('Knockout Route')).toBeTruthy();
  });
});
