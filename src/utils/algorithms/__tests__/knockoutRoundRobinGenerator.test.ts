import { describe, expect, it } from 'vitest';
import { GroupStanding } from '../../../types';
import { generateKnockoutRoundRobin } from '../knockoutRoundRobinGenerator';

function standing(pairId: string, rank: number, qualified: boolean): GroupStanding {
  return {
    pairId,
    teamName: pairId,
    played: 3,
    wins: 2,
    losses: 1,
    setsWon: 4,
    setsLost: 2,
    setDifference: 2,
    pointsFor: 90,
    pointsAgainst: 70,
    pointDifference: 20,
    rank,
    qualified,
  };
}

describe('generateKnockoutRoundRobin', () => {
  it('includes every qualified team, not only group winners', () => {
    const matches = generateKnockoutRoundRobin(
      't1',
      new Map([
        ['A', [standing('a1', 1, true), standing('a2', 2, true), standing('a3', 3, false)]],
        ['B', [standing('b1', 1, true), standing('b2', 2, true), standing('b3', 3, false)]],
      ]),
      ['A', 'B']
    );
    const teamIds = new Set(matches.flatMap((match) => [match.pair1Id, match.pair2Id]));

    expect(matches).toHaveLength(6);
    expect(teamIds).toEqual(new Set(['a1', 'a2', 'b1', 'b2']));
  });

  it('falls back to one winner per group for older standings without qualified flags', () => {
    const matches = generateKnockoutRoundRobin(
      't1',
      new Map([
        ['A', [standing('a1', 1, false), standing('a2', 2, false)]],
        ['B', [standing('b1', 1, false), standing('b2', 2, false)]],
        ['C', [standing('c1', 1, false), standing('c2', 2, false)]],
      ]),
      ['A', 'B', 'C']
    );
    const teamIds = new Set(matches.flatMap((match) => [match.pair1Id, match.pair2Id]));

    expect(matches).toHaveLength(3);
    expect(teamIds).toEqual(new Set(['a1', 'b1', 'c1']));
  });
});
