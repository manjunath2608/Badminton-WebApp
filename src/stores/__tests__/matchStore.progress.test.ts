import { describe, it, expect, beforeEach } from 'vitest';
import { useMatchStore } from '../matchStore';
import { useCourtStore } from '../courtStore';
import { useScoreHistoryStore } from '../scoreHistoryStore';
import { calculateGroupStandings } from '../../utils/algorithms/standingsCalculator';
import type { Match, MatchScore } from '../../types';

const oneSetPlayed: MatchScore = {
  sets: [{ pair1Points: 15, pair2Points: 9, isComplete: true, winnerId: 'p1' }],
  setsWonByPair1: 1,
  setsWonByPair2: 0,
  totalPointsPair1: 15,
  totalPointsPair2: 9,
  isComplete: false,
};

function liveMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'm1',
    tournamentId: 't1',
    pair1Id: 'p1',
    pair2Id: 'p2',
    status: 'in_progress',
    stage: 'group',
    courtId: 'c1',
    startedAt: '2026-05-23T10:00:00.000Z',
    score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false },
    createdAt: '2026-05-23T09:00:00.000Z',
    ...overrides,
  };
}

describe('saveMatchProgress (save between sets)', () => {
  beforeEach(() => {
    useMatchStore.setState({ matches: { m1: liveMatch() } });
    useCourtStore.setState({
      courts: { c1: { id: 'c1', tournamentId: 't1', name: 'Court 1', status: 'in_use', currentMatchId: 'm1', matchesPlayed: 0 } },
    });
    useScoreHistoryStore.setState({ events: {} });
  });

  it('keeps the match live on its court and stores the sets played so far', () => {
    const result = useMatchStore.getState().saveMatchProgress('m1', oneSetPlayed);
    expect(result.ok).toBe(true);

    const saved = useMatchStore.getState().matches.m1;
    expect(saved.status).toBe('in_progress');
    expect(saved.completedAt).toBeUndefined();
    expect(saved.score.sets).toHaveLength(1);
    expect(saved.score.isComplete).toBe(false);
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'in_use', currentMatchId: 'm1', matchesPlayed: 0 });
    expect(Object.values(useScoreHistoryStore.getState().events)).toHaveLength(1);
  });

  it('can be saved again after the next set (progress is overwritten, not duplicated)', () => {
    const store = useMatchStore.getState();
    store.saveMatchProgress('m1', oneSetPlayed);
    const twoSets: MatchScore = {
      ...oneSetPlayed,
      sets: [...oneSetPlayed.sets, { pair1Points: 10, pair2Points: 15, isComplete: true, winnerId: 'p2' }],
      setsWonByPair2: 1,
      totalPointsPair1: 25,
      totalPointsPair2: 24,
    };
    expect(useMatchStore.getState().saveMatchProgress('m1', twoSets).ok).toBe(true);
    expect(useMatchStore.getState().matches.m1.score.sets).toHaveLength(2);
  });

  it('does not count as a result: standings and match status ignore it until the match is completed', () => {
    useMatchStore.getState().saveMatchProgress('m1', oneSetPlayed);
    const names = new Map([['p1', 'A'], ['p2', 'B']]);

    const before = calculateGroupStandings(['p1', 'p2'], Object.values(useMatchStore.getState().matches), names, 1);
    expect(before.every((row) => row.played === 0 && row.wins === 0 && row.setsWon === 0)).toBe(true);

    const finished: MatchScore = {
      sets: [
        { pair1Points: 15, pair2Points: 9, isComplete: true, winnerId: 'p1' },
        { pair1Points: 15, pair2Points: 11, isComplete: true, winnerId: 'p1' },
      ],
      setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 30, totalPointsPair2: 20, winnerId: 'p1', isComplete: true,
    };
    expect(useMatchStore.getState().completeMatch('m1', finished).ok).toBe(true);
    const after = calculateGroupStandings(['p1', 'p2'], Object.values(useMatchStore.getState().matches), names, 1);
    expect(after.find((row) => row.pairId === 'p1')).toMatchObject({ played: 1, wins: 1 });
  });

  it('refuses to touch a finished match or to store an already-decided score', () => {
    const decided: MatchScore = { ...oneSetPlayed, winnerId: 'p1', isComplete: true };
    expect(useMatchStore.getState().saveMatchProgress('m1', decided)).toMatchObject({ ok: false, code: 'invalid_status' });

    useMatchStore.setState({ matches: { m1: liveMatch({ status: 'completed', completedAt: '2026-05-23T10:30:00.000Z' }) } });
    expect(useMatchStore.getState().saveMatchProgress('m1', oneSetPlayed)).toMatchObject({ ok: false, code: 'invalid_status' });
    expect(useMatchStore.getState().matches.m1.status).toBe('completed');
  });

  it('rejects a stale save from a device that has not seen the latest score', () => {
    const result = useMatchStore.getState().saveMatchProgress('m1', oneSetPlayed, { expectedRevision: 'old-revision' });
    expect(result).toMatchObject({ ok: false, code: 'stale_match' });
    expect(useMatchStore.getState().matches.m1.score.sets).toHaveLength(0);
  });
});
