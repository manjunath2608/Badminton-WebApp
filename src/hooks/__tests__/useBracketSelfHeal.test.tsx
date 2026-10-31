import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupStanding, Match, Tournament } from '../../types';
import { useMatchStore } from '../../stores/matchStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { advanceWinner } from '../../utils/algorithms/bracketGenerator';
import { generateKnockoutStage, getBracketMatches } from '../../utils/plateBracket';
import { useBracketSelfHeal } from '../useBracketSelfHeal';

vi.mock('../usePermissions', () => ({ usePermissions: () => ({ canManageKnockout: true, canEditScores: true }) }));
vi.mock('../../components/AuthContext', () => ({ useAuth: () => ({ isConfigured: false }) }));
vi.mock('../../components/FirebaseSyncProvider', () => ({ useSyncStatus: () => 'synced' }));

function standing(pairId: string, rank: number): GroupStanding {
  return {
    pairId, teamName: pairId, played: 2, wins: 3 - rank, losses: rank - 1, setsWon: 2, setsLost: 1, setDifference: 1,
    pointsFor: 40, pointsAgainst: 35, pointDifference: 5, rank, qualified: false,
  };
}

describe('useBracketSelfHeal', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    useMatchStore.setState({ matches: {} });
  });

  it('writes back a bracket that lost a winner, after the data has settled, and then stays quiet', () => {
    const standings = new Map(['A', 'B'].map((g) => [g, [1, 2].map((r) => standing(`${g}${r}`, r))]));
    const stage = generateKnockoutStage('t1', standings, ['A', 'B'], false, 2, {});
    const tournament: Tournament = {
      id: 't1', name: 'Cat', date: '2026-10-31', venue: 'Hall', numberOfCourts: 2, status: 'knockout', format: 'pool_to_bracket',
      settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: false },
      knockoutBracket: stage.bracket, createdAt: 'x', updatedAt: 'x',
    };
    // Semi-final 0 finished (match record), but the stored bracket never learned about it.
    const sf0 = stage.matches.find((m) => m.stage === 'semifinal')!;
    const done: Match = {
      ...sf0, status: 'completed',
      score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 20, winnerId: sf0.pair1Id, isComplete: true },
    };
    const matches = Object.fromEntries(stage.matches.map((m) => [m.id, m.id === done.id ? done : m]));
    useTournamentStore.setState({ tournaments: { t1: tournament }, activeTournamentId: 't1' });
    useMatchStore.setState({ matches });
    const advanced = advanceWinner(stage.bracket, done.id, done.pair1Id, done.pair2Id, getBracketMatches(stage.bracket, Object.values(matches)));
    expect(advanced.updatedBracket.slots.find((s) => s.stage === 'final')!.pair1Id).toBe(done.pair1Id); // the writer's own view

    renderHook(() => useBracketSelfHeal('t1'));
    act(() => { vi.advanceTimersByTime(1000); });
    // Not yet: the data is given time to settle first.
    expect(useTournamentStore.getState().tournaments.t1.knockoutBracket!.slots.find((s) => s.stage === 'final')!.pair1Id).toBeUndefined();
    act(() => { vi.advanceTimersByTime(2000); });
    const slots = useTournamentStore.getState().tournaments.t1.knockoutBracket!.slots;
    expect(slots.find((s) => s.matchId === done.id)!.winnerId).toBe(done.pair1Id);
    expect(slots.find((s) => s.stage === 'final')!.pair1Id).toBe(done.pair1Id);

    const updatedAt = useTournamentStore.getState().tournaments.t1.updatedAt;
    act(() => { vi.advanceTimersByTime(10000); });
    expect(useTournamentStore.getState().tournaments.t1.updatedAt).toBe(updatedAt);
  });
});
