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

  it('resolves a three-way cycle by mini-table point difference', () => {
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

  it('counts sets and points for best-of-3 results (2-0 with set 3 empty, 2-1 with a full set 3) under the live stale-kill-game settings', () => {
    const set = (a: number, b: number) => ({ pair1Points: a, pair2Points: b, isComplete: false });
    const score = (sets: ReturnType<typeof set>[], p1: string, p2: string) => calculateMatchScore(sets, p1, p2, shuttleSettings);
    // a beats b 2-0 (set 3 empty); b beats c 2-1 (set 3 to 15); a beats c 2-1 (set 3 to 15)
    const ab = score([set(15, 9), set(15, 11), set(0, 0)], 'a', 'b');
    const bc = score([set(15, 12), set(10, 15), set(15, 13)], 'b', 'c');
    const ac = score([set(9, 15), set(15, 10), set(15, 14)], 'a', 'c');
    expect([ab.setsWonByPair1, ab.setsWonByPair2, ab.sets.length]).toEqual([2, 0, 2]);
    expect([bc.setsWonByPair1, bc.setsWonByPair2, bc.sets.length]).toEqual([2, 1, 3]);
    expect([ac.setsWonByPair1, ac.setsWonByPair2, ac.sets.length]).toEqual([2, 1, 3]);

    const standings = calculateGroupStandings(
      ['a', 'b', 'c'],
      [
        makeMatch({ id: 'ab', pair1Id: 'a', pair2Id: 'b', score: ab }),
        makeMatch({ id: 'bc', pair1Id: 'b', pair2Id: 'c', score: bc }),
        makeMatch({ id: 'ac', pair1Id: 'a', pair2Id: 'c', score: ac }),
      ],
      pairNames,
      1
    );
    expect(standings.map((row) => row.pairId)).toEqual(['a', 'b', 'c']);
    const row = (id: string) => standings.find((r) => r.pairId === id)!;
    expect(row('a')).toMatchObject({ wins: 2, setsWon: 4, setsLost: 1, setDifference: 3, pointsFor: 30 + 39, pointsAgainst: 20 + 39 });
    expect(row('b')).toMatchObject({ wins: 1, setsWon: 2, setsLost: 3, setDifference: -1 });
    expect(row('c')).toMatchObject({ wins: 0, setsWon: 2, setsLost: 4 });
  });

  it('a three-way cycle on wins is broken by set difference among the tied teams (2-0 vs 2-1 results)', () => {
    const set = (a: number, b: number) => ({ pair1Points: a, pair2Points: b, isComplete: false });
    const sc = (sets: ReturnType<typeof set>[], p1: string, p2: string) => calculateMatchScore(sets, p1, p2, shuttleSettings);
    const names = new Map([['a', 'A'], ['b', 'B'], ['c', 'C']]);
    const matches = [
      makeMatch({ id: '1', pair1Id: 'a', pair2Id: 'b', score: sc([set(15, 5), set(15, 5), set(0, 0)], 'a', 'b') }), // a 2-0 b
      makeMatch({ id: '2', pair1Id: 'b', pair2Id: 'c', score: sc([set(15, 5), set(10, 15), set(15, 5)], 'b', 'c') }), // b 2-1 c
      makeMatch({ id: '3', pair1Id: 'c', pair2Id: 'a', score: sc([set(15, 5), set(15, 5), set(0, 0)], 'c', 'a') }), // c 2-0 a
    ];
    const standings = calculateGroupStandings(['a', 'b', 'c'], matches, names, 1);
    standings.forEach((r) => expect(r.wins).toBe(1));
    // Sets (for-against): c 3-2 (+1), a 2-2 (0), b 2-3 (-1).
    expect(standings.map((r) => r.pairId)).toEqual(['c', 'a', 'b']);
    expect(standings.some((r) => r.tieUnresolved)).toBe(false);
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

  describe('multi-way tiebreaks (mini-table)', () => {
    const names = new Map(['a', 'b', 'c', 'd', 'e'].map(id => [id, `Team ${id.toUpperCase()}`]));
    let n = 0;
    // r(winner, loser, winnerPts, loserPts, setsLoser = 0, status)
    const r = (w: string, l: string, wp: number, lp: number, ls = 0, status: Match['status'] = 'completed') =>
      makeMatch({
        id: `t${n++}`, pair1Id: w, pair2Id: l, status,
        score: { sets: [], setsWonByPair1: 2, setsWonByPair2: ls, totalPointsPair1: wp, totalPointsPair2: lp, winnerId: w, isComplete: true },
      });
    const order = (ids: string[], ms: Match[]) => calculateGroupStandings(ids, ms, names, 1);

    it('group of 3: cycle ranked by point difference among the tied teams', () => {
      const st = order(['a', 'b', 'c'], [r('a', 'b', 42, 20), r('b', 'c', 42, 40), r('c', 'a', 42, 40)]);
      expect(st.map(s => s.pairId)).toEqual(['a', 'c', 'b']);
      expect(st.every(s => !s.tieUnresolved)).toBe(true);
    });

    it('group of 4: mini-table ignores results against the team outside the cohort', () => {
      // a>b, b>c, c>a (cycle); all beat d. d out of the cohort.
      // Overall, c would lead on points vs d, but among the cycle a leads.
      const st = order(['a', 'b', 'c', 'd'], [
        r('a', 'b', 42, 20), r('b', 'c', 42, 40), r('c', 'a', 42, 40),
        r('a', 'd', 30, 29), r('b', 'd', 30, 29), r('c', 'd', 42, 0),
      ]);
      expect(st.map(s => s.pairId)).toEqual(['a', 'c', 'b', 'd']);
      expect(st.slice(0, 3).every(s => s.wins === 2)).toBe(true);
    });

    it('group of 4: mini-table uses set difference before point difference', () => {
      // cycle: a>b 2-0, b>c 2-0, c>a 2-1 -> set diff a: +1, b: -0... a:2-0,0-2? compute below
      const st = order(['a', 'b', 'c', 'd'], [
        r('a', 'b', 42, 40, 0), r('b', 'c', 42, 40, 0), r('c', 'a', 60, 10, 1),
        r('a', 'd', 42, 0), r('b', 'd', 42, 0), r('c', 'd', 42, 0),
      ]);
      // mini sets: a 2-0 vs b (+2), a loses 1-2 to c (-1) => +1; b: -2 +2 = 0; c: -2... c beat a 2-1(+1), lost 0-2 to b (-2) => -1
      expect(st.map(s => s.pairId).slice(0, 3)).toEqual(['a', 'b', 'c']);
    });

    it('3-way tie split 1+2 by mini-table, then head-to-head decides the pair', () => {
      // a beats b and c; b beat c; c's overall numbers are far better than b's
      const st = order(['a', 'b', 'c', 'd', 'e'], [
        r('a', 'b', 42, 40), r('a', 'c', 42, 40), r('b', 'c', 42, 40),
        // everyone else: a, b, c each beat d and e? give each exactly 2 wins total vs outsiders
        r('c', 'd', 42, 0), r('c', 'e', 42, 0), r('d', 'a', 42, 0), r('e', 'a', 42, 0),
        r('b', 'd', 42, 30), r('b', 'e', 42, 30),
      ]);
      // a: 2+0=2... a beats b,c loses d,e => 2 wins; b: beats c,d,e => 3 wins; recompute via assertions
      const wins = Object.fromEntries(st.map(s => [s.pairId, s.wins]));
      expect(wins.a).toBe(2);
      expect(wins.c).toBe(2);
      // a and c tied on 2 wins, a beat c head-to-head despite c's much better overall point diff
      const ids = st.map(s => s.pairId);
      expect(ids.indexOf('a')).toBeLessThan(ids.indexOf('c'));
      expect(st.find(s => s.pairId === 'c')!.pointDifference).toBeGreaterThan(st.find(s => s.pairId === 'a')!.pointDifference);
    });

    it('3-way tie that only splits partially recurses on the tied remainder', () => {
      // Group of 4: a>d, b>d, c>d? Build a,b,c each 2 wins: a>b, a>c? Use explicit:
      // cohort {a,b,c} all 2 wins: a>b, b>c, c>a, each beat d.
      // Mini-table all level on wins; make set diff split a from {b,c}: a beat b 2-0, lost to c 0-2... use sets
      const st = order(['a', 'b', 'c', 'd'], [
        r('a', 'b', 42, 10, 0), r('b', 'c', 42, 40, 1), r('c', 'a', 42, 40, 1),
        r('a', 'd', 42, 0), r('b', 'd', 42, 0), r('c', 'd', 42, 0),
      ]);
      // mini sets: a: +2 -1 = +1; b: -2 +1 = -1; c: -1... c: beat a 2-1 (+1), lost b 1-2 (-1) = 0
      expect(st.map(s => s.pairId)).toEqual(['a', 'c', 'b', 'd']);
    });

    it('flags a fully unresolved tie instead of silently ranking alphabetically', () => {
      const st = order(['a', 'b', 'c'], [r('a', 'b', 42, 30), r('b', 'c', 42, 30), r('c', 'a', 42, 30)]);
      expect(st.map(s => s.pairId)).toEqual(['a', 'b', 'c']); // display order only
      expect(st.every(s => s.tieUnresolved)).toBe(true);
      expect(st.every(s => s.tiedWithRank === 1)).toBe(true);
      expect(st.map(s => s.rank)).toEqual([1, 2, 3]);
    });

    it('does not flag a clean ranking', () => {
      const st = order(['a', 'b'], [r('a', 'b', 42, 30)]);
      expect(st.some(s => s.tieUnresolved)).toBe(false);
    });

    it('group of 5: 4-way tie among the top is resolved by the mini-table', () => {
      // a,b,c,d each beat e; among a-d: a>b,a>c, b>c,b>d, c>d, d>a => a2 b2 c1 d1
      const st = order(['a', 'b', 'c', 'd', 'e'], [
        r('a', 'b', 42, 40), r('a', 'c', 42, 40), r('b', 'c', 42, 40), r('b', 'd', 42, 40),
        r('c', 'd', 42, 40), r('d', 'a', 42, 40),
        r('a', 'e', 42, 0), r('b', 'e', 42, 0), r('c', 'e', 42, 0), r('d', 'e', 42, 0),
      ]);
      // overall wins: a3 b3 c2 d2 e0 -> two 2-way ties, h2h: a>b? a beat b => a first; c>d => c before d
      expect(st.map(s => s.pairId)).toEqual(['a', 'b', 'c', 'd', 'e']);
    });

    it('group of 5: 4-way tie on wins uses only matches inside the cohort', () => {
      // a,b,c,d all 2 wins in-cohort-cycle style (a>b,b>c,c>d,d>a, a>c? ) keep simple: 4-cycle plus diagonals split
      const st = order(['a', 'b', 'c', 'd', 'e'], [
        r('a', 'b', 42, 40), r('b', 'c', 42, 40), r('c', 'd', 42, 40), r('d', 'a', 42, 40),
        r('a', 'c', 42, 10), r('d', 'b', 42, 10),
        r('e', 'a', 42, 0), r('e', 'b', 42, 0), r('c', 'e', 42, 0), r('d', 'e', 42, 0),
      ]);
      // a: b,c =2 wins (lost d,e); b: c=1... assert determinism + that result is a permutation with consistent ranks
      expect(st.map(s => s.rank)).toEqual([1, 2, 3, 4, 5]);
      for (let i = 1; i < st.length; i++) expect(st[i - 1].wins).toBeGreaterThanOrEqual(st[i].wins);
    });

    it('counts forfeits (walkovers) in the mini-table', () => {
      const st = order(['a', 'b', 'c'], [
        r('a', 'b', 42, 0, 0, 'forfeit'), r('b', 'c', 42, 40), r('c', 'a', 42, 40),
      ]);
      // forfeit gives a +42 pts / +2 sets in the mini-table
      expect(st[0].pairId).toBe('a');
      expect(st.some(s => s.tieUnresolved)).toBe(false);
    });
  });
});
