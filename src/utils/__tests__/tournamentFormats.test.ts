import { describe, expect, it } from 'vitest';
import { FORMAT_META } from '../../types';
import { shouldUseRoundRobinKnockout } from '../tournamentFormats';

describe('tournament format helpers', () => {
  it('uses round-robin playoffs whenever that format is selected', () => {
    expect(shouldUseRoundRobinKnockout('pool_to_round_robin_playoff', 'bracket', 2, 4, 1)).toBe(true);
  });

  it('preserves the legacy 3-court group-winner round-robin playoff shortcut', () => {
    expect(shouldUseRoundRobinKnockout('pool_to_bracket', 'bracket', 3, 3, 1)).toBe(true);
  });

  it('uses bracket playoffs for regular bracket formats outside the shortcut', () => {
    expect(shouldUseRoundRobinKnockout('pool_to_bracket', 'bracket', 4, 4, 1)).toBe(false);
  });

  it('does not expose beta labels in current format metadata', () => {
    expect(Object.values(FORMAT_META).some((meta) => 'beta' in meta)).toBe(false);
  });

  it('marks formats without complete product flows as unavailable', () => {
    expect(FORMAT_META.double_elimination.available).toBe(false);
    expect(FORMAT_META.swiss_ladder.available).toBe(false);
    expect(FORMAT_META.pool_to_bracket.available).toBe(true);
    expect(FORMAT_META.round_robin.available).toBe(true);
    expect(FORMAT_META.pool_to_round_robin_playoff.available).toBe(true);
    expect(FORMAT_META.single_elimination.available).toBe(true);
  });
});
