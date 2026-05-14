import { describe, expect, it } from 'vitest';
import { GroupStanding, Pair } from '../../types';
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
});
