import { beforeEach, describe, expect, it } from 'vitest';
import type { Match, MatchScore } from '../../types';
import { useCourtStore } from '../courtStore';
import { useMatchStore } from '../matchStore';
import { useScoreHistoryStore } from '../scoreHistoryStore';

function score(overrides: Partial<MatchScore> = {}): MatchScore {
  return {
    sets: [],
    setsWonByPair1: 0,
    setsWonByPair2: 0,
    totalPointsPair1: 0,
    totalPointsPair2: 0,
    isComplete: false,
    ...overrides,
  };
}

function completedScore(): MatchScore {
  return score({
    sets: [
      { pair1Points: 21, pair2Points: 10, isComplete: true, winnerId: 'p1' },
      { pair1Points: 21, pair2Points: 15, isComplete: true, winnerId: 'p1' },
    ],
    setsWonByPair1: 2,
    totalPointsPair1: 42,
    totalPointsPair2: 25,
    winnerId: 'p1',
    isComplete: true,
  });
}

function match(overrides: Partial<Match> = {}): Match {
  return {
    id: 'm1',
    tournamentId: 't1',
    pair1Id: 'p1',
    pair2Id: 'p2',
    score: score(),
    status: 'scheduled',
    stage: 'group',
    courtId: 'c1',
    createdAt: '2026-05-23T09:00:00.000Z',
    ...overrides,
  };
}

describe('matchStore command integration', () => {
  beforeEach(() => {
    useMatchStore.setState({ matches: {} });
    useCourtStore.setState({ courts: {} });
    useScoreHistoryStore.setState({ events: {} });
  });

  it('keeps local Zustand start and complete updates coherent across stores', () => {
    useMatchStore.setState({ matches: { m1: match() } });
    useCourtStore.setState({
      courts: {
        c1: {
          id: 'c1',
          tournamentId: 't1',
          name: 'Court 1',
          status: 'available',
          matchesPlayed: 0,
        },
      },
    });

    const startResult = useMatchStore.getState().startMatch('m1', {
      now: '2026-05-23T10:00:00.000Z',
      eventId: 'start-event',
    });

    expect(startResult.ok).toBe(true);
    expect(useMatchStore.getState().matches.m1.status).toBe('in_progress');
    expect(useCourtStore.getState().courts.c1).toMatchObject({
      status: 'in_use',
      currentMatchId: 'm1',
      matchesPlayed: 0,
    });
    expect(useScoreHistoryStore.getState().events['start-event'].type).toBe('match_start');

    const completeResult = useMatchStore.getState().completeMatch('m1', completedScore(), {
      now: '2026-05-23T10:20:00.000Z',
      eventId: 'complete-event',
    });

    expect(completeResult.ok).toBe(true);
    expect(useMatchStore.getState().matches.m1).toMatchObject({
      status: 'completed',
      completedAt: '2026-05-23T10:20:00.000Z',
    });
    expect(useCourtStore.getState().courts.c1).toMatchObject({
      status: 'available',
      currentMatchId: undefined,
      matchesPlayed: 1,
    });
    expect(useScoreHistoryStore.getState().events['complete-event'].type).toBe('match_complete');
  });
});
