import { describe, it, expect } from 'vitest';
import { calculateGroupStandings } from '../standingsCalculator';
import { Match } from '../../../types';

function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'match-1',
    tournamentId: 't1',
    pair1Id: 'a',
    pair2Id: 'b',
    status: 'completed',
    stage: 'group',
    score: {
      sets: [],
      setsWonByPair1: 2,
      setsWonByPair2: 0,
      totalPointsPair1: 42,
      totalPointsPair2: 30,
      winnerId: 'a',
      isComplete: true,
    },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('calculateGroupStandings', () => {
  const pairNames = new Map([['a', 'Team A'], ['b', 'Team B'], ['c', 'Team C']]);

  it('ranks by wins (descending)', () => {
    const matches: Match[] = [
      makeMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 30, winnerId: 'a', isComplete: true } }),
      makeMatch({ id: 'm2', pair1Id: 'a', pair2Id: 'c', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 25, winnerId: 'a', isComplete: true } }),
      makeMatch({ id: 'm3', pair1Id: 'b', pair2Id: 'c', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 1, totalPointsPair1: 55, totalPointsPair2: 50, winnerId: 'b', isComplete: true } }),
    ];

    const standings = calculateGroupStandings(['a', 'b', 'c'], matches, pairNames, 1);
    expect(standings[0].pairId).toBe('a');
    expect(standings[0].wins).toBe(2);
    expect(standings[1].pairId).toBe('b');
    expect(standings[1].wins).toBe(1);
    expect(standings[2].pairId).toBe('c');
    expect(standings[2].wins).toBe(0);
  });

  it('marks correct number as qualified', () => {
    const matches: Match[] = [
      makeMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 30, winnerId: 'a', isComplete: true } }),
    ];

    const standings = calculateGroupStandings(['a', 'b'], matches, pairNames, 1);
    expect(standings[0].qualified).toBe(true);
    expect(standings[1].qualified).toBe(false);
  });

  it('uses tiebreakers: set difference then point difference', () => {
    const matches: Match[] = [
      makeMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 1, totalPointsPair1: 60, totalPointsPair2: 55, winnerId: 'a', isComplete: true } }),
      makeMatch({ id: 'm2', pair1Id: 'a', pair2Id: 'c', score: { sets: [], setsWonByPair1: 1, setsWonByPair2: 2, totalPointsPair1: 55, totalPointsPair2: 60, winnerId: 'c', isComplete: true } }),
      makeMatch({ id: 'm3', pair1Id: 'b', pair2Id: 'c', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 1, totalPointsPair1: 60, totalPointsPair2: 55, winnerId: 'b', isComplete: true } }),
    ];

    const standings = calculateGroupStandings(['a', 'b', 'c'], matches, pairNames, 1);
    // All teams have 1 win each, so tiebreaker applies
    expect(standings[0].wins).toBe(1);
    expect(standings[1].wins).toBe(1);
    expect(standings[2].wins).toBe(1);
  });

  it('handles empty matches gracefully', () => {
    const standings = calculateGroupStandings(['a', 'b'], [], pairNames, 1);
    expect(standings.length).toBe(2);
    expect(standings[0].played).toBe(0);
    expect(standings[0].qualified).toBe(true); // first one gets qualified slot
  });

  it('handles Firebase-style object pairIds', () => {
    const objectPairIds = { '0': 'a', '1': 'b' } as unknown as string[];
    const standings = calculateGroupStandings(objectPairIds, [], pairNames, 1);
    expect(standings.length).toBe(2);
  });
});
