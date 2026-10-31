import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AuthContext, type AuthContextValue } from '../../components/AuthContext';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useToastStore } from '../../stores/toastStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Court, Match, Pair, Tournament } from '../../types';
import type { UserRole } from '../../types/auth';
import { LiveOperationsPage } from '../LiveOperationsPage';

const emptyScore = {
  sets: [],
  setsWonByPair1: 0,
  setsWonByPair2: 0,
  totalPointsPair1: 0,
  totalPointsPair2: 0,
  isComplete: false,
};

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
    status: 'group_stage',
    format: 'pool_to_bracket',
    settings: {
      pointsPerSet: 21,
      numberOfSets: 3,
      deuceRule: 'standard',
      pairsAdvancingPerGroup: 1,
      thirdPlacePlayoff: true,
      knockoutFormat: 'bracket',
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makePair(id: string, teamName: string): Pair {
  return {
    id,
    teamName,
    player1: { id: `${id}-p1`, name: `${teamName} One` },
    player2: { id: `${id}-p2`, name: `${teamName} Two` },
    tournamentId: 'tournament-1',
    isActive: true,
    checkedIn: true,
    createdAt: '2026-05-01T10:00:00.000Z',
  };
}

function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'match-1',
    tournamentId: 'tournament-1',
    pair1Id: 'pair-1',
    pair2Id: 'pair-2',
    score: emptyScore,
    status: 'scheduled',
    stage: 'group',
    groupId: 'group-1',
    round: 1,
    scheduledTime: '2026-05-02T09:00:00',
    createdAt: '2026-05-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeCourt(overrides: Partial<Court> = {}): Court {
  return {
    id: 'court-1',
    tournamentId: 'tournament-1',
    name: 'Court 1',
    status: 'available',
    matchesPlayed: 0,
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

function seedBaseState() {
  const tournament = makeTournament();
  useTournamentStore.setState({
    tournaments: { [tournament.id]: tournament },
    activeTournamentId: tournament.id,
  });
  usePairStore.setState({
    pairs: {
      'pair-1': makePair('pair-1', 'Alpha'),
      'pair-2': makePair('pair-2', 'Bravo'),
      'pair-3': makePair('pair-3', 'Charlie'),
      'pair-4': makePair('pair-4', 'Delta'),
    },
  });
  useGroupStore.setState({
    groups: {
      'group-1': {
        id: 'group-1',
        tournamentId: tournament.id,
        name: 'A',
        pairIds: ['pair-1', 'pair-2', 'pair-3', 'pair-4'],
        matchIds: ['match-live', 'match-next', 'match-done'],
        createdAt: '2026-05-01T10:00:00.000Z',
      },
    },
  });
}

function renderOperations(role: UserRole = 'editor', search = '') {
  return render(
    <AuthContext.Provider value={authForRole(role)}>
      <MemoryRouter initialEntries={[`/tournament/tournament-1/operations${search}`]}>
        <Routes>
          <Route path="/tournament/:id/operations" element={<LiveOperationsPage />} />
          <Route path="/tournament/:id/groups" element={<div>Groups Route</div>} />
          <Route path="/tournament/:id/knockout" element={<div>Knockout Route</div>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('LiveOperationsPage', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useCourtStore.setState({ courts: {} });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    useToastStore.setState({ toasts: [] });
    localStorage.clear();
  });

  it('renders live court state, next playable matches, and health blockers', () => {
    seedBaseState();
    useCourtStore.setState({
      courts: {
        'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'in_use', currentMatchId: 'match-live' }),
        'court-2': makeCourt({ id: 'court-2', name: 'Court 2', status: 'available' }),
        'court-3': makeCourt({ id: 'court-3', name: 'Court 3', status: 'in_use', currentMatchId: 'match-done' }),
      },
    });
    useMatchStore.setState({
      matches: {
        'match-live': makeMatch({ id: 'match-live', status: 'in_progress', courtId: 'court-1' }),
        'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4', scheduledTime: '2026-05-02T09:30:00' }),
        'match-done': makeMatch({ id: 'match-done', status: 'completed', courtId: 'court-3' }),
      },
    });

    renderOperations();

    expect(screen.getByRole('heading', { level: 2, name: 'Live' })).toBeTruthy();
    expect(screen.queryByText('Quick Scoring')).toBeNull();
    expect(screen.queryByText('Tournament Status Summary')).toBeNull();
    expect(screen.getByText('Next on this court')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Continue scoring/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Alpha vs Bravo').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Charlie vs Delta').length).toBeGreaterThan(0);
    expect(screen.getByText('Court is stuck on a non-live match')).toBeTruthy();
  });

  it('repairs stale court assignments from the health panel', () => {
    seedBaseState();
    useCourtStore.setState({
      courts: {
        'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'in_use', currentMatchId: 'match-done' }),
      },
    });
    useMatchStore.setState({
      matches: {
        'match-done': makeMatch({ id: 'match-done', status: 'completed', courtId: 'court-1' }),
      },
    });

    renderOperations();
    fireEvent.click(screen.getByRole('button', { name: /Repair stale courts/i }));

    expect(useCourtStore.getState().courts['court-1'].status).toBe('available');
    expect(useCourtStore.getState().courts['court-1'].currentMatchId).toBeUndefined();
  });

  it('starts a queued match on an available court and routes to scoring context', () => {
    seedBaseState();
    useCourtStore.setState({
      courts: {
        'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'available' }),
      },
    });
    useMatchStore.setState({
      matches: {
        'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4' }),
      },
    });

    renderOperations();
    fireEvent.click(screen.getByRole('button', { name: /Start on Court 1/i }));

    expect(useMatchStore.getState().matches['match-next'].status).toBe('in_progress');
    expect(useMatchStore.getState().matches['match-next'].courtId).toBe('court-1');
    expect(useCourtStore.getState().courts['court-1'].status).toBe('in_use');
    expect(useCourtStore.getState().courts['court-1'].currentMatchId).toBe('match-next');
    expect(screen.getByText('Groups Route')).toBeTruthy();
  });

  it('puts a live match with no score back to not started and frees its court', () => {
    seedBaseState();
    useCourtStore.setState({
      courts: { 'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'in_use', currentMatchId: 'match-live' }) },
    });
    useMatchStore.setState({
      matches: { 'match-live': makeMatch({ id: 'match-live', status: 'in_progress', courtId: 'court-1', startedAt: '2026-05-02T09:00:00.000Z' }) },
    });

    renderOperations('scorekeeper');
    fireEvent.click(screen.getByRole('button', { name: /Put back to not started/i }));

    expect(useMatchStore.getState().matches['match-live'].status).toBe('scheduled');
    expect(useCourtStore.getState().courts['court-1']).toMatchObject({ status: 'available', currentMatchId: undefined });
  });

  it('offers no put-back once points were saved', () => {
    seedBaseState();
    useCourtStore.setState({
      courts: { 'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'in_use', currentMatchId: 'match-live' }) },
    });
    useMatchStore.setState({
      matches: {
        'match-live': makeMatch({
          id: 'match-live', status: 'in_progress', courtId: 'court-1',
          score: { ...emptyScore, sets: [{ pair1Points: 21, pair2Points: 10, isComplete: true }] },
        }),
      },
    });
    renderOperations('editor');
    expect(screen.queryByRole('button', { name: /Put back to not started/i })).toBeNull();
  });

  it('a court in maintenance never blocks starting a match: it starts and the court keeps its mark', () => {
    seedBaseState();
    useCourtStore.setState({
      courts: { 'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'maintenance' }) },
    });
    useMatchStore.setState({
      matches: { 'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4', courtId: 'court-1' }) },
    });

    renderOperations();
    fireEvent.click(screen.getByRole('button', { name: /Start scoring/i }));

    expect(useMatchStore.getState().matches['match-next'].status).toBe('in_progress');
    expect(useCourtStore.getState().courts['court-1'].status).toBe('maintenance');
    expect(screen.getByText('Groups Route')).toBeTruthy();
  });

  it('with no court free the match can still be started', () => {
    seedBaseState();
    useMatchStore.setState({
      matches: { 'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4', groupId: undefined }) },
    });

    renderOperations();
    fireEvent.click(screen.getByRole('button', { name: /Start without a court/i }));

    expect(useMatchStore.getState().matches['match-next'].status).toBe('in_progress');
  });

  describe('walkover / withdraw', () => {
    function seedTeamsOnly() {
      seedBaseState();
      useCourtStore.setState({ courts: { 'court-1': makeCourt({ id: 'court-1', name: 'Court 1' }) } });
      useMatchStore.setState({ matches: { 'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4' }) } });
    }

    it('opens the team picker from ?action=withdraw and hands the chosen team to the wizard', () => {
      seedTeamsOnly();
      renderOperations('editor', '?action=withdraw');
      const picker = screen.getByRole('dialog', { name: 'Walkover / withdraw' });
      expect(picker).toBeTruthy();
      fireEvent.click(within(picker).getByRole('button', { name: /Charlie/ }));
      expect(screen.getByRole('dialog', { name: 'Withdrawal / Forfeit Wizard' })).toBeTruthy();
      expect(screen.queryByRole('dialog', { name: 'Walkover / withdraw' })).toBeNull();
    });

    it('opens the picker from the header button', () => {
      seedTeamsOnly();
      renderOperations('editor');
      expect(screen.queryByRole('dialog')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Walkover \/ withdraw/i }));
      expect(screen.getByRole('dialog', { name: 'Walkover / withdraw' })).toBeTruthy();
    });

    it('does not offer withdrawal to scorekeepers or viewers, even with the deep link', () => {
      seedTeamsOnly();
      renderOperations('scorekeeper', '?action=withdraw');
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.queryByRole('button', { name: /Walkover \/ withdraw/i })).toBeNull();
      cleanup();
      renderOperations('viewer', '?action=withdraw');
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  describe('court suggestions on game day', () => {
    const courtCard = (name: string) => screen.getByRole('heading', { level: 4, name }).closest('div.rounded-xl') as HTMLElement;
    const queueItem = (label: string) => screen.getAllByText(label).map((el) => el.closest('li')).find(Boolean) as HTMLElement;
    const setGroupCourt = (courtId: string) => useGroupStore.setState((state) => ({
      groups: { ...state.groups, 'group-1': { ...state.groups['group-1'], courtId } },
    }));

    it('a match on a deleted court is unassigned: suggested for a free court and offered Assign court', () => {
      seedBaseState();
      useCourtStore.setState({ courts: { 'court-1': makeCourt({ id: 'court-1', name: 'Court 1' }) } });
      useMatchStore.setState({ matches: { 'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4', courtId: 'deleted-court' }) } });

      renderOperations();

      expect(within(courtCard('Court 1')).getByText('Next on this court')).toBeTruthy();
      expect(within(courtCard('Court 1')).getByText('Charlie vs Delta')).toBeTruthy();
      expect(within(queueItem('Charlie vs Delta')).getByRole('button', { name: 'Assign court' })).toBeTruthy();
    });

    it('Start puts a match whose court was deleted on its own group court, not another free court', () => {
      seedBaseState();
      setGroupCourt('court-2');
      useCourtStore.setState({
        courts: {
          'court-1': makeCourt({ id: 'court-1', name: 'Court 1' }),
          'court-2': makeCourt({ id: 'court-2', name: 'Court 2' }),
        },
      });
      useMatchStore.setState({ matches: { 'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4', courtId: 'deleted-court' }) } });

      renderOperations();
      fireEvent.click(within(queueItem('Charlie vs Delta')).getByRole('button', { name: 'Start on Court 2' }));

      expect(useMatchStore.getState().matches['match-next'].status).toBe('in_progress');
      expect(useMatchStore.getState().matches['match-next'].courtId).toBe('court-2');
      expect(useCourtStore.getState().courts['court-1'].status).toBe('available');
    });

    it('asks for a court instead of taking another group\'s court when its own is busy', () => {
      seedBaseState();
      setGroupCourt('court-1');
      useGroupStore.setState((state) => ({
        groups: { ...state.groups, 'group-2': { id: 'group-2', tournamentId: 'tournament-1', name: 'B', pairIds: [], matchIds: [], courtId: 'court-2', createdAt: '2026-05-01T10:00:00.000Z' } },
      }));
      useCourtStore.setState({
        courts: {
          'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'maintenance' }),
          'court-2': makeCourt({ id: 'court-2', name: 'Court 2' }),
        },
      });
      useMatchStore.setState({
        matches: {
          'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4', courtId: 'deleted-court' }),
          'match-b': makeMatch({ id: 'match-b', groupId: 'group-2', courtId: 'court-2', scheduledTime: '2026-05-02T11:00:00' }),
        },
      });

      renderOperations();
      fireEvent.click(within(queueItem('Charlie vs Delta')).getByRole('button', { name: 'Choose court' }));

      expect(screen.getByRole('dialog', { name: 'Assign court' })).toBeTruthy();
      expect(useMatchStore.getState().matches['match-next'].status).toBe('scheduled');
      expect(useMatchStore.getState().matches['match-next'].courtId).toBe('deleted-court');
    });

    it('finds the next match for a court beyond the first 8 in the queue', () => {
      seedBaseState();
      useCourtStore.setState({
        courts: {
          'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'in_use', currentMatchId: 'match-live' }),
          'court-2': makeCourt({ id: 'court-2', name: 'Court 2' }),
        },
      });
      const early = Object.fromEntries(Array.from({ length: 9 }, (_, idx) => [`early-${idx}`, makeMatch({
        id: `early-${idx}`, pair1Id: 'pair-3', pair2Id: 'pair-4', courtId: 'court-1', scheduledTime: `2026-05-02T09:0${idx}:00`,
      })]));
      useMatchStore.setState({
        matches: {
          ...early,
          'match-live': makeMatch({ id: 'match-live', status: 'in_progress', courtId: 'court-1', pair1Id: 'pair-3', pair2Id: 'pair-4' }),
          'match-late': makeMatch({ id: 'match-late', courtId: 'court-2', scheduledTime: '2026-05-02T12:00:00' }),
        },
      });

      renderOperations();

      expect(within(courtCard('Court 2')).getByText('Next on this court')).toBeTruthy();
      expect(within(courtCard('Court 2')).getByText('Alpha vs Bravo')).toBeTruthy();
      expect(screen.getByText('10 queued')).toBeTruthy();
    });

    it('skips a match whose team is still on court and never suggests one team for two courts', () => {
      seedBaseState();
      useCourtStore.setState({
        courts: {
          'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'in_use', currentMatchId: 'match-live' }),
          'court-2': makeCourt({ id: 'court-2', name: 'Court 2' }),
          'court-3': makeCourt({ id: 'court-3', name: 'Court 3' }),
        },
      });
      useMatchStore.setState({
        matches: {
          'match-live': makeMatch({ id: 'match-live', status: 'in_progress', courtId: 'court-1', pair1Id: 'pair-1', pair2Id: 'pair-2' }),
          'match-ac': makeMatch({ id: 'match-ac', pair1Id: 'pair-1', pair2Id: 'pair-3', scheduledTime: '2026-05-02T09:10:00' }),
          'match-cd': makeMatch({ id: 'match-cd', pair1Id: 'pair-3', pair2Id: 'pair-4', scheduledTime: '2026-05-02T09:20:00' }),
          'match-bd': makeMatch({ id: 'match-bd', pair1Id: 'pair-4', pair2Id: 'pair-3', scheduledTime: '2026-05-02T09:30:00' }),
        },
      });

      renderOperations();

      expect(within(courtCard('Court 2')).getByText('Charlie vs Delta')).toBeTruthy();
      expect(within(courtCard('Court 3')).queryByText('Next on this court')).toBeNull();
      expect(within(queueItem('Alpha vs Charlie')).getByRole('button', { name: /Team still on court/ }).hasAttribute('disabled')).toBe(true);
    });
  });

  describe('event-day role gating', () => {
    function seedQueuedMatchAndStaleCourt() {
      seedBaseState();
      useCourtStore.setState({
        courts: {
          'court-1': makeCourt({ id: 'court-1', name: 'Court 1', status: 'available' }),
          'court-2': makeCourt({ id: 'court-2', name: 'Court 2', status: 'in_use', currentMatchId: 'match-done' }),
        },
      });
      useMatchStore.setState({
        matches: {
          'match-next': makeMatch({ id: 'match-next', pair1Id: 'pair-3', pair2Id: 'pair-4' }),
          'match-done': makeMatch({ id: 'match-done', status: 'completed', courtId: 'court-2' }),
        },
      });
    }

    it.each(['owner', 'admin', 'editor'] as const)('%s can start matches and repair courts', (role) => {
      seedQueuedMatchAndStaleCourt();
      renderOperations(role);
      expect(screen.getAllByRole('button', { name: /Start on Court 1/i }).length).toBeGreaterThan(0);
      expect(screen.getByRole('button', { name: /Repair stale courts/i })).toBeTruthy();
    });

    it('scorekeepers can start and score matches but not repair or assign courts', () => {
      seedQueuedMatchAndStaleCourt();
      renderOperations('scorekeeper');
      expect(screen.getAllByRole('button', { name: /Start on Court 1/i }).length).toBeGreaterThan(0);
      expect(screen.queryByRole('button', { name: /Repair stale courts/i })).toBeNull();
    });

    it('viewers get no scoring or court controls', () => {
      seedQueuedMatchAndStaleCourt();
      renderOperations('viewer');
      expect(screen.queryByRole('button', { name: /Start on Court 1/i })).toBeNull();
      expect(screen.queryByRole('button', { name: /Repair stale courts/i })).toBeNull();
    });
  });
});
