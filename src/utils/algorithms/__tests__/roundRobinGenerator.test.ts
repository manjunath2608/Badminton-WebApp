import { describe, expect, it } from 'vitest';
import { distributeIntoGroups, generateRoundRobinMatches, getBalancedGroupCount } from '../roundRobinGenerator';

describe('getBalancedGroupCount', () => {
  it('reduces a requested group count when it would create a 2-team group', () => {
    expect(getBalancedGroupCount(23, 8)).toBe(7);
  });

  it('keeps valid requested group counts', () => {
    expect(getBalancedGroupCount(24, 8)).toBe(8);
    expect(getBalancedGroupCount(12, 4)).toBe(4);
  });

  it('auto-selects the most groups possible without 2-team groups', () => {
    expect(getBalancedGroupCount(20)).toBe(6);
    expect(getBalancedGroupCount(8)).toBe(2);
  });

  it('never recommends a group count that creates a 1- or 2-team group for realistic tournament sizes', () => {
    for (let pairCount = 6; pairCount <= 64; pairCount++) {
      const requestedGroups = Math.ceil(pairCount / 3);
      const groupCount = getBalancedGroupCount(pairCount, requestedGroups);
      const groups = distributeIntoGroups(
        Array.from({ length: pairCount }, (_, idx) => `p${idx + 1}`),
        groupCount
      );

      expect(groups.every((group) => group.length >= 3)).toBe(true);
    }
  });

  it('caps overly aggressive configured group counts to preserve competitive groups', () => {
    const cases = [
      { pairCount: 22, requested: 8, expected: 7 },
      { pairCount: 23, requested: 8, expected: 7 },
      { pairCount: 25, requested: 9, expected: 8 },
      { pairCount: 29, requested: 10, expected: 9 },
    ];

    cases.forEach(({ pairCount, requested, expected }) => {
      expect(getBalancedGroupCount(pairCount, requested)).toBe(expected);
    });
  });
});

describe('distributeIntoGroups', () => {
  it('creates balanced groups when using the recommended count', () => {
    const pairIds = Array.from({ length: 23 }, (_, idx) => `p${idx + 1}`);
    const groupCount = getBalancedGroupCount(pairIds.length, 8);
    const groups = distributeIntoGroups(pairIds, groupCount);

    expect(groups).toHaveLength(7);
    expect(groups.every((group) => group.length >= 3)).toBe(true);
    expect(groups.flat()).toHaveLength(pairIds.length);
  });

  it('keeps group sizes within one team of each other after balancing', () => {
    const pairIds = Array.from({ length: 31 }, (_, idx) => `p${idx + 1}`);
    const groups = distributeIntoGroups(pairIds, getBalancedGroupCount(pairIds.length, 10));
    const sizes = groups.map((group) => group.length);

    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
  });

  it('supports a 13-team category with three requested groups', () => {
    const pairIds = Array.from({ length: 13 }, (_, idx) => `p${idx + 1}`);
    const groupCount = getBalancedGroupCount(pairIds.length, 3);
    const groups = distributeIntoGroups(pairIds, groupCount);
    const matchCount = groups.reduce((sum, group) => sum + (group.length * (group.length - 1)) / 2, 0);

    expect(groupCount).toBe(3);
    expect(groups.map((group) => group.length).sort((a, b) => a - b)).toEqual([4, 4, 5]);
    expect(matchCount).toBe(22);
    expect(new Set(groups.flat()).size).toBe(13);
  });
});

describe('generateRoundRobinMatches', () => {
  it('generates every matchup exactly once for a 3-team group', () => {
    const matches = generateRoundRobinMatches('t1', 'g1', ['a', 'b', 'c']);
    const matchups = matches.map((match) => [match.pair1Id, match.pair2Id].sort().join('-')).sort();

    expect(matchups).toEqual(['a-b', 'a-c', 'b-c']);
  });

  it('generates the exact nC2 match count for every generated group', () => {
    const pairIds = Array.from({ length: 23 }, (_, idx) => `p${idx + 1}`);
    const groups = distributeIntoGroups(pairIds, getBalancedGroupCount(pairIds.length, 8));

    groups.forEach((group, idx) => {
      const matches = generateRoundRobinMatches('t1', `g${idx + 1}`, group);
      expect(matches).toHaveLength((group.length * (group.length - 1)) / 2);
    });
  });
});
