import { describe, it, expect } from 'vitest';
import { compareWildcardCandidates, getQualifiedPairIds, getWildcardPairIds } from '../qualification';
import type { GroupStanding } from '../../types';

function standing(overrides: Partial<GroupStanding> = {}): GroupStanding {
  return {
    pairId: 'p1',
    teamName: 'Team',
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    setsWon: 0,
    setsLost: 0,
    setDifference: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    pointDifference: 0,
    rank: 1,
    qualified: false,
    ...overrides,
  };
}

describe('compareWildcardCandidates', () => {
  it('ranks lower group rank first regardless of metrics', () => {
    const secondPlace = standing({ pairId: 'a', rank: 2, played: 3, wins: 1 });
    const thirdPlace = standing({ pairId: 'b', rank: 3, played: 3, wins: 3 });
    expect(compareWildcardCandidates(secondPlace, thirdPlace)).toBeLessThan(0);
    expect(compareWildcardCandidates(thirdPlace, secondPlace)).toBeGreaterThan(0);
  });

  it('compares win ratio, not raw wins, across groups of different sizes', () => {
    // Small group: 2 of 3 = 0.667 win ratio. Large group: 3 of 5 = 0.6.
    const smallGroup = standing({ pairId: 'a', rank: 2, played: 3, wins: 2 });
    const largeGroup = standing({ pairId: 'b', rank: 2, played: 5, wins: 3 });
    expect(compareWildcardCandidates(smallGroup, largeGroup)).toBeLessThan(0);
  });

  it('compares set difference per match when win ratios tie', () => {
    // Both 0.5 win ratio; a averages +1 set/match, b averages +0.5.
    const a = standing({ pairId: 'a', rank: 2, played: 2, wins: 1, setDifference: 2 });
    const b = standing({ pairId: 'b', rank: 2, played: 4, wins: 2, setDifference: 2 });
    expect(compareWildcardCandidates(a, b)).toBeLessThan(0);
  });

  it('compares point difference per match when set differences tie', () => {
    const a = standing({ pairId: 'a', rank: 2, played: 3, wins: 2, pointDifference: 30 });
    const b = standing({ pairId: 'b', rank: 2, played: 3, wins: 2, pointDifference: 12 });
    expect(compareWildcardCandidates(a, b)).toBeLessThan(0);
  });

  it('compares points scored per match when point differences tie', () => {
    const a = standing({ pairId: 'a', rank: 2, played: 2, wins: 1, pointsFor: 84 });
    const b = standing({ pairId: 'b', rank: 2, played: 4, wins: 2, pointsFor: 120 });
    // 42/match vs 30/match
    expect(compareWildcardCandidates(a, b)).toBeLessThan(0);
  });

  it('treats zero matches played as ratio 0 and falls back to team name', () => {
    const a = standing({ pairId: 'a', teamName: 'Alpha', rank: 2, played: 0, wins: 0 });
    const b = standing({ pairId: 'b', teamName: 'Beta', rank: 2, played: 0, wins: 0 });
    expect(compareWildcardCandidates(a, b)).toBeLessThan(0);
    const withWins = standing({ pairId: 'c', rank: 2, played: 2, wins: 1 });
    expect(compareWildcardCandidates(withWins, a)).toBeLessThan(0);
  });
});

describe('getQualifiedPairIds with wildcards', () => {
  it('picks the wildcard by per-match performance across unequal group sizes', () => {
    // Group A (3 teams, everyone played 2): runner-up a2 has 1/2 wins = 0.5.
    // Group B (5 teams, everyone played 4): runner-up b2 has 3/4 wins = 0.75.
    // Raw wins favour b2 either way here, but ratios are what is compared.
    const groupA: GroupStanding[] = [
      standing({ pairId: 'a1', teamName: 'A1', rank: 1, played: 2, wins: 2, qualified: true }),
      standing({ pairId: 'a2', teamName: 'A2', rank: 2, played: 2, wins: 1 }),
      standing({ pairId: 'a3', teamName: 'A3', rank: 3, played: 2, wins: 0 }),
    ];
    const groupB: GroupStanding[] = [
      standing({ pairId: 'b1', teamName: 'B1', rank: 1, played: 4, wins: 4, qualified: true }),
      standing({ pairId: 'b2', teamName: 'B2', rank: 2, played: 4, wins: 3 }),
      standing({ pairId: 'b3', teamName: 'B3', rank: 3, played: 4, wins: 2 }),
      standing({ pairId: 'b4', teamName: 'B4', rank: 4, played: 4, wins: 1 }),
      standing({ pairId: 'b5', teamName: 'B5', rank: 5, played: 4, wins: 0 }),
    ];
    const standingsByGroup = new Map([
      ['Group A', groupA],
      ['Group B', groupB],
    ]);

    const qualified = getQualifiedPairIds(standingsByGroup, ['Group A', 'Group B'], 1, {
      wildcardAdvancers: 1,
    });

    // b2 (0.75 win ratio) beats a2 (0.5) for the wildcard slot.
    expect(qualified).toEqual(['a1', 'b1', 'b2']);
  });

  it('prefers the smaller-group candidate when its win ratio is higher despite fewer raw wins', () => {
    // a2: 2/3 wins = 0.667 beats b2: 3/5 wins = 0.6 even though 3 raw wins > 2.
    const groupA: GroupStanding[] = [
      standing({ pairId: 'a1', rank: 1, played: 3, wins: 3, qualified: true }),
      standing({ pairId: 'a2', teamName: 'A2', rank: 2, played: 3, wins: 2 }),
      standing({ pairId: 'a3', rank: 3, played: 3, wins: 1 }),
      standing({ pairId: 'a4', rank: 4, played: 3, wins: 0 }),
    ];
    const groupB: GroupStanding[] = [
      standing({ pairId: 'b1', rank: 1, played: 5, wins: 5, qualified: true }),
      standing({ pairId: 'b2', teamName: 'B2', rank: 2, played: 5, wins: 3 }),
      standing({ pairId: 'b3', rank: 3, played: 5, wins: 3 }),
      standing({ pairId: 'b4', rank: 4, played: 5, wins: 2 }),
      standing({ pairId: 'b5', rank: 5, played: 5, wins: 1 }),
      standing({ pairId: 'b6', rank: 6, played: 5, wins: 1 }),
    ];
    const standingsByGroup = new Map([
      ['Group A', groupA],
      ['Group B', groupB],
    ]);

    const wildcards = getWildcardPairIds(standingsByGroup, ['Group A', 'Group B'], 1, {
      wildcardAdvancers: 1,
    });

    expect([...wildcards]).toEqual(['a2']);
  });
});
