import { describe, it, expect } from 'vitest';
import { validateMatchSets } from '../matchValidation';
import { SetScore, TournamentSettings } from '../../../types';

const baseSettings: TournamentSettings = {
  pointsPerSet: 21,
  numberOfSets: 3,
  deuceRule: 'standard',
  pairsAdvancingPerGroup: 1,
  thirdPlacePlayoff: true,
};

const killGameSettings: TournamentSettings = {
  ...baseSettings,
  killGamePoints: 5,
};

const emptySet = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });

describe('validateMatchSets', () => {
  it('rejects when no scores are entered at all', () => {
    const result = validateMatchSets([emptySet(), emptySet(), emptySet()], baseSettings);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(['Enter scores for at least one set']);
  });

  it('accepts a valid 2-0 sweep', () => {
    const sets: SetScore[] = [
      { pair1Points: 21, pair2Points: 15, isComplete: true },
      { pair1Points: 21, pair2Points: 18, isComplete: true },
      emptySet(),
    ];
    const result = validateMatchSets(sets, baseSettings);
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('rejects tied non-zero scores in a set with a clear label', () => {
    const sets: SetScore[] = [
      { pair1Points: 21, pair2Points: 21, isComplete: false },
      emptySet(),
      emptySet(),
    ];
    const result = validateMatchSets(sets, baseSettings);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.includes('Set 1') && e.toLowerCase().includes('tied'))).toBe(true);
  });

  it('flags an invalid in-deuce margin (e.g. 25-21)', () => {
    const sets: SetScore[] = [
      { pair1Points: 25, pair2Points: 21, isComplete: false },
      emptySet(),
      emptySet(),
    ];
    const result = validateMatchSets(sets, baseSettings);
    expect(result.valid).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0]).toMatch(/^Set 1:/);
  });

  it('skips kill-game validation when first two sets are not split 1-1', () => {
    // Pair 1 won both regular sets — kill game shouldn't be validated even
    // if a stray score sits in the third slot.
    const sets: SetScore[] = [
      { pair1Points: 21, pair2Points: 15, isComplete: true },
      { pair1Points: 21, pair2Points: 18, isComplete: true },
      { pair1Points: 99, pair2Points: 0, isComplete: false }, // garbage, should be ignored
    ];
    const result = validateMatchSets(sets, killGameSettings);
    expect(result.valid).toBe(true);
  });

  it('validates kill-game scores when first two sets are split 1-1', () => {
    const sets: SetScore[] = [
      { pair1Points: 21, pair2Points: 15, isComplete: true },
      { pair1Points: 17, pair2Points: 21, isComplete: true },
      // 6 > kill-game cap of 5
      { pair1Points: 6, pair2Points: 3, isComplete: false },
    ];
    const result = validateMatchSets(sets, killGameSettings);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.startsWith('Kill Game:'))).toBe(true);
  });
});

describe('validateMatchSets with raw stored settings', () => {
  it('normalizes stored 2-set no-draw settings to the kill-game format internally', () => {
    // The store keeps numberOfSets=2 for the "2 games + kill game" format.
    // Passing those raw settings must behave like the normalized 3-set format.
    const rawStoredSettings: TournamentSettings = {
      ...baseSettings,
      numberOfSets: 2,
      allowMatchDraws: false,
      killGamePoints: undefined,
    };

    // Split 1-1 with an invalid kill-game score (5 > default kill-game cap of 3)
    const sets: SetScore[] = [
      { pair1Points: 21, pair2Points: 15, isComplete: true },
      { pair1Points: 17, pair2Points: 21, isComplete: true },
      { pair1Points: 5, pair2Points: 1, isComplete: false },
    ];
    const result = validateMatchSets(sets, rawStoredSettings);
    expect(result.valid).toBe(false);
    expect(result.errors.some(e => e.startsWith('Kill Game:'))).toBe(true);

    // A valid kill game passes
    const validSets: SetScore[] = [
      { pair1Points: 21, pair2Points: 15, isComplete: true },
      { pair1Points: 17, pair2Points: 21, isComplete: true },
      { pair1Points: 3, pair2Points: 1, isComplete: true },
    ];
    expect(validateMatchSets(validSets, rawStoredSettings).valid).toBe(true);
  });
});
