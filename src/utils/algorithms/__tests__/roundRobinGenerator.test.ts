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
});

describe('generateRoundRobinMatches', () => {
  it('generates every matchup exactly once for a 3-team group', () => {
    const matches = generateRoundRobinMatches('t1', 'g1', ['a', 'b', 'c']);
    const matchups = matches.map((match) => [match.pair1Id, match.pair2Id].sort().join('-')).sort();

    expect(matchups).toEqual(['a-b', 'a-c', 'b-c']);
  });
});
