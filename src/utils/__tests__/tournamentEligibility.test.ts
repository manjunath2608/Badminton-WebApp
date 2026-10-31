import { describe, expect, it } from 'vitest';
import { GroupStanding, Pair } from '../../types';
import { getCutLineTies } from '../groupQualification';
import { getCompetingPairs, getWithdrawnPairIds, removeWithdrawnFromStandings } from '../tournamentEligibility';

function pair(id: string, overrides: Partial<Pair> = {}): Pair {
  return {
    id,
    teamName: id.toUpperCase(),
    player1: { id: `${id}-1`, name: `${id} One` },
    player2: { id: `${id}-2`, name: `${id} Two` },
    tournamentId: 't1',
    isActive: true,
    checkedIn: true,
    createdAt: '2026-05-01T10:00:00.000Z',
    ...overrides,
  };
}

function standing(pairId: string, rank: number): GroupStanding {
  return {
    pairId,
    teamName: pairId.toUpperCase(),
    played: 1,
    wins: 1,
    losses: 0,
    setsWon: 1,
    setsLost: 0,
    setDifference: 1,
    pointsFor: 21,
    pointsAgainst: 10,
    pointDifference: 11,
    rank,
    qualified: rank <= 2,
  };
}

describe('tournament eligibility helpers', () => {
  it('keeps withdrawn teams visible but removes them from future competition pools', () => {
    const pairs = [
      pair('active'),
      pair('withdrawn', { withdrawnAt: '2026-05-01T11:00:00.000Z' }),
      pair('inactive', { isActive: false }),
    ];

    expect(getCompetingPairs(pairs).map((p) => p.id)).toEqual(['active']);
    expect([...getWithdrawnPairIds(pairs)]).toEqual(['withdrawn']);
  });

  it('promotes the next eligible standing when a qualified team withdraws', () => {
    const result = removeWithdrawnFromStandings(
      [standing('p1', 1), standing('p2', 2), standing('p3', 3)],
      new Set(['p1']),
      2
    );

    expect(result.map((s) => [s.pairId, s.rank, s.qualified])).toEqual([
      ['p2', 1, true],
      ['p3', 2, true],
    ]);
  });
  describe('tie diagnostics after a withdrawal', () => {
    type Tied = GroupStanding & { tieUnresolved?: boolean; tiedWithRank?: number };
    const tied = (pairId: string, rank: number, tiedWithRank?: number): Tied => ({
      ...standing(pairId, rank), ...(tiedWithRank ? { tieUnresolved: true, tiedWithRank } : {}),
    });
    const flags = (rows: Tied[]) => rows.map((r) => [r.pairId, r.rank, r.tieUnresolved ?? false, r.tiedWithRank ?? null]);

    it('a tie that sat below the withdrawn team follows the closed-up ranks', () => {
      // W 1st, B and C level for 2nd-3rd. Without W they are level for 1st-2nd: both advance, no cut-line tie.
      const rows = removeWithdrawnFromStandings(
        [tied('w', 1), tied('b', 2, 2), tied('c', 3, 2), tied('d', 4)], new Set(['w']), 2
      ) as Tied[];
      expect(flags(rows)).toEqual([['b', 1, true, 1], ['c', 2, true, 1], ['d', 3, false, null]]);
      expect(getCutLineTies(new Map([['G', rows]]), 2, 4)).toEqual([]);
    });

    it('a tie that now straddles the cut line is found (withdrawn team ranked above a 3rd-4th tie)', () => {
      const rows = removeWithdrawnFromStandings(
        [tied('a', 1), tied('w', 2), tied('c', 3, 3), tied('d', 4, 3)], new Set(['w']), 2
      ) as Tied[];
      expect(flags(rows)).toEqual([['a', 1, false, null], ['c', 2, true, 2], ['d', 3, true, 2]]);
      expect(getCutLineTies(new Map([['G', rows]]), 2, 4)).toEqual([{ groupName: 'G', rank: 2, teamNames: ['C', 'D'], cut: 'main' }]);
    });

    it('a tie with the withdrawn team is no tie any more', () => {
      const rows = removeWithdrawnFromStandings(
        [tied('a', 1), tied('b', 2, 2), tied('w', 3, 2)], new Set(['w']), 2
      ) as Tied[];
      expect(flags(rows)).toEqual([['a', 1, false, null], ['b', 2, false, null]]);
    });

    it('a three-way tie that loses one member stays a two-way tie at the same rank', () => {
      const rows = removeWithdrawnFromStandings(
        [tied('a', 1, 1), tied('w', 2, 1), tied('b', 3, 1)], new Set(['w']), 2
      ) as Tied[];
      expect(flags(rows)).toEqual([['a', 1, true, 1], ['b', 2, true, 1]]);
    });
  });
});
