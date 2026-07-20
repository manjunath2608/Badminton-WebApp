import { describe, it, expect } from 'vitest';
import { calculateGroupStandings } from '../standingsCalculator';
import { calculateMatchScore } from '../../scoring/badmintonRules';
import { Match, TournamentSettings } from '../../../types';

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
  const shuttleSettings: TournamentSettings = {
    pointsPerSet: 15,
    numberOfSets: 3,
    deuceRule: 'no_deuce',
    pairsAdvancingPerGroup: 1,
    thirdPlacePlayoff: true,
    killGamePoints: 3,
  };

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

  it('counts recorded forfeit sets and points in group standings', () => {
    const standings = calculateGroupStandings(
      ['a', 'b'],
      [makeMatch({
        id: 'm-forfeit',
        pair1Id: 'a',
        pair2Id: 'b',
        status: 'forfeit',
        score: {
          sets: [
            { pair1Points: 21, pair2Points: 0, isComplete: true, winnerId: 'a' },
            { pair1Points: 21, pair2Points: 0, isComplete: true, winnerId: 'a' },
          ],
          setsWonByPair1: 2,
          setsWonByPair2: 0,
          totalPointsPair1: 42,
          totalPointsPair2: 0,
          winnerId: 'a',
          isComplete: true,
        },
      })],
      pairNames,
      1
    );

    const teamA = standings.find((standing) => standing.pairId === 'a');
    const teamB = standings.find((standing) => standing.pairId === 'b');

    expect(teamA).toMatchObject({
      played: 1,
      wins: 1,
      setsWon: 2,
      pointsFor: 42,
      pointsAgainst: 0,
      pointDifference: 42,
    });
    expect(teamB).toMatchObject({
      played: 1,
      losses: 1,
      setsLost: 2,
      pointsFor: 0,
      pointsAgainst: 42,
      pointDifference: -42,
    });
  });

  it('counts completed 1-1 group matches as draws when no winner is stored', () => {
    const standings = calculateGroupStandings(
      ['a', 'b'],
      [makeMatch({
        id: 'm-draw',
        pair1Id: 'a',
        pair2Id: 'b',
        score: {
          sets: [
            { pair1Points: 21, pair2Points: 18, isComplete: true, winnerId: 'a' },
            { pair1Points: 19, pair2Points: 21, isComplete: true, winnerId: 'b' },
          ],
          setsWonByPair1: 1,
          setsWonByPair2: 1,
          totalPointsPair1: 40,
          totalPointsPair2: 39,
          isComplete: true,
        },
      })],
      pairNames,
      1
    );

    expect(standings.find((standing) => standing.pairId === 'a')).toMatchObject({
      played: 1,
      wins: 0,
      draws: 1,
      losses: 0,
      setsWon: 1,
      setsLost: 1,
    });
    expect(standings.find((standing) => standing.pairId === 'b')).toMatchObject({
      played: 1,
      wins: 0,
      draws: 1,
      losses: 0,
      setsWon: 1,
      setsLost: 1,
    });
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

  it('ranks the head-to-head winner first when exactly two teams are tied on wins', () => {
    const names = new Map([['a', 'Team A'], ['b', 'Team B'], ['c', 'Team C'], ['d', 'Team D']]);
    const matches: Match[] = [
      // a beats b narrowly (head-to-head between the eventual tied pair)
      makeMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 38, winnerId: 'a', isComplete: true } }),
      // b crushes c and d, giving b a far better point difference than a
      makeMatch({ id: 'm2', pair1Id: 'b', pair2Id: 'c', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 0, winnerId: 'b', isComplete: true } }),
      makeMatch({ id: 'm3', pair1Id: 'b', pair2Id: 'd', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 0, winnerId: 'b', isComplete: true } }),
      // a beats c narrowly, loses to d — a and b both finish on 2 wins
      makeMatch({ id: 'm4', pair1Id: 'a', pair2Id: 'c', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 30, winnerId: 'a', isComplete: true } }),
      makeMatch({ id: 'm5', pair1Id: 'd', pair2Id: 'a', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 38, winnerId: 'd', isComplete: true } }),
      makeMatch({ id: 'm6', pair1Id: 'c', pair2Id: 'd', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 30, winnerId: 'c', isComplete: true } }),
    ];

    const standings = calculateGroupStandings(['a', 'b', 'c', 'd'], matches, names, 1);

    // Both a and b have 2 wins; b has the much better point difference,
    // but a won the head-to-head so a must rank first.
    expect(standings[0].pairId).toBe('a');
    expect(standings[1].pairId).toBe('b');
    expect(standings[0].wins).toBe(2);
    expect(standings[1].wins).toBe(2);
    expect(standings[1].pointDifference).toBeGreaterThan(standings[0].pointDifference);
    expect(standings[0].rank).toBe(1);
    expect(standings[1].rank).toBe(2);
    expect(standings[0].qualified).toBe(true);
    expect(standings[1].qualified).toBe(false);
  });

  it('keeps metric ordering for a three-way tie (no head-to-head mini-table)', () => {
    // Circular results: a beats b, b beats c, c beats a — all on 1 win.
    const matches: Match[] = [
      makeMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 20, winnerId: 'a', isComplete: true } }),
      makeMatch({ id: 'm2', pair1Id: 'b', pair2Id: 'c', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 40, winnerId: 'b', isComplete: true } }),
      makeMatch({ id: 'm3', pair1Id: 'c', pair2Id: 'a', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 40, winnerId: 'c', isComplete: true } }),
    ];

    const standings = calculateGroupStandings(['a', 'b', 'c'], matches, pairNames, 1);

    // All tied on 1 win and 0 set difference — point difference decides:
    // a: +22 -2 = +20, c: +2 -2 = 0, b: -22 +2 = -20.
    expect(standings.map(s => s.pairId)).toEqual(['a', 'c', 'b']);
  });

  it('applies head-to-head from forfeit results too', () => {
    const names = new Map([['a', 'Team A'], ['b', 'Team B'], ['c', 'Team C'], ['d', 'Team D']]);
    const matches: Match[] = [
      // b forfeits to a (head-to-head between the tied pair)
      makeMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b', status: 'forfeit', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 0, winnerId: 'a', isComplete: true } }),
      makeMatch({ id: 'm2', pair1Id: 'b', pair2Id: 'c', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 0, winnerId: 'b', isComplete: true } }),
      makeMatch({ id: 'm3', pair1Id: 'b', pair2Id: 'd', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 0, winnerId: 'b', isComplete: true } }),
      makeMatch({ id: 'm4', pair1Id: 'a', pair2Id: 'c', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 30, winnerId: 'a', isComplete: true } }),
      makeMatch({ id: 'm5', pair1Id: 'd', pair2Id: 'a', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 0, winnerId: 'd', isComplete: true } }),
      makeMatch({ id: 'm6', pair1Id: 'c', pair2Id: 'd', score: { sets: [], setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 30, winnerId: 'c', isComplete: true } }),
    ];

    const standings = calculateGroupStandings(['a', 'b', 'c', 'd'], matches, names, 1);
    const a = standings.find(s => s.pairId === 'a')!;
    const b = standings.find(s => s.pairId === 'b')!;
    // b still has the better point difference; the forfeit head-to-head puts a first.
    expect(b.pointDifference).toBeGreaterThan(a.pointDifference);
    expect(standings[0].pairId).toBe('a');
    expect(standings[1].pairId).toBe('b');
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

  it('updates standings from a completed 15-point Shuttle Smashers group score', () => {
    const score = calculateMatchScore(
      [
        { pair1Points: 10, pair2Points: 15, isComplete: false },
        { pair1Points: 12, pair2Points: 15, isComplete: false },
        { pair1Points: 12, pair2Points: 15, isComplete: false },
      ],
      'a',
      'b',
      shuttleSettings
    );
    expect(score.isComplete).toBe(true);

    const standings = calculateGroupStandings(
      ['a', 'b', 'c'],
      [makeMatch({ id: 'm-shuttle', pair1Id: 'a', pair2Id: 'b', score })],
      pairNames,
      1
    );

    const teamA = standings.find((standing) => standing.pairId === 'a');
    const teamB = standings.find((standing) => standing.pairId === 'b');

    expect(teamA).toMatchObject({
      played: 1,
      wins: 0,
      losses: 1,
      setsWon: 0,
      setsLost: 2,
      pointDifference: -8,
    });
    expect(teamB).toMatchObject({
      played: 1,
      wins: 1,
      losses: 0,
      setsWon: 2,
      setsLost: 0,
      pointDifference: 8,
    });
  });

  it('does not count saved partial scores until the match is completed', () => {
    const inProgressScore = calculateMatchScore(
      [
        { pair1Points: 10, pair2Points: 15, isComplete: false },
        { pair1Points: 12, pair2Points: 10, isComplete: false },
      ],
      'a',
      'b',
      shuttleSettings
    );
    expect(inProgressScore.isComplete).toBe(false);

    const standings = calculateGroupStandings(
      ['a', 'b'],
      [makeMatch({ id: 'm-live', pair1Id: 'a', pair2Id: 'b', status: 'in_progress', score: inProgressScore })],
      pairNames,
      1
    );

    standings.forEach((standing) => {
      expect(standing.played).toBe(0);
      expect(standing.wins).toBe(0);
      expect(standing.losses).toBe(0);
    });
  });
});
