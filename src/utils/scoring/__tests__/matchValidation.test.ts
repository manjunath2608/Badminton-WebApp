import { describe, it, expect } from 'vitest';
import { validateMatchSets } from '../matchValidation';
import { calculateMatchScore, normalizeScoringSettings } from '../badmintonRules';
import { SetScore, TournamentSettings } from '../../../types';

const baseSettings: TournamentSettings = {
  pointsPerSet: 21,
  numberOfSets: 3,
  deuceRule: 'standard',
  pairsAdvancingPerGroup: 1,
  thirdPlacePlayoff: true,
};

// Stored shape of the "2 games + kill game" format (the engine normalises it to 3 sets + kill game).
const killGameSettings: TournamentSettings = {
  ...baseSettings,
  numberOfSets: 2,
  allowMatchDraws: false,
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

describe('validateMatchSets ignores sets after the match is decided', () => {
  // Real event: group = best of 3 to 15, knockout = best of 3 to 21, both no deuce.
  const group: TournamentSettings = { ...baseSettings, pointsPerSet: 15, deuceRule: 'no_deuce', allowMatchDraws: false };
  const knockout: TournamentSettings = { ...baseSettings, pointsPerSet: 21, deuceRule: 'no_deuce', allowMatchDraws: false };
  const set = (a: number, b: number): SetScore => ({ pair1Points: a, pair2Points: b, isComplete: false });

  it('accepts a 2-0 with a stray tied set 3 (15-10, 15-10, 10-10)', () => {
    const sets = [set(15, 10), set(15, 10), set(10, 10)];
    expect(validateMatchSets(sets, group)).toEqual({ valid: true, errors: [] });
    // and the stray set is not part of the saved score
    const score = calculateMatchScore(sets, 'a', 'b', group);
    expect(score.isComplete).toBe(true);
    expect(score.winnerId).toBe('a');
    expect(score.sets).toHaveLength(2);
    expect(score.totalPointsPair1).toBe(30);
    expect(score.totalPointsPair2).toBe(20);
  });

  it('accepts a 2-0 with an over-target stray set 3 in the knockout', () => {
    expect(validateMatchSets([set(21, 18), set(21, 19), set(30, 2)], knockout).valid).toBe(true);
  });

  it('still validates set 3 when the first two sets are split', () => {
    const result = validateMatchSets([set(15, 10), set(10, 15), set(10, 10)], group);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(['Set 3: Scores cannot be tied']);
    expect(validateMatchSets([set(15, 10), set(10, 15), set(16, 10)], group).errors[0]).toMatch(/^Set 3:/);
  });

  it('still validates the deciding sets themselves', () => {
    expect(validateMatchSets([set(16, 10), set(15, 10), set(0, 0)], group).errors[0]).toMatch(/^Set 1:/);
  });

  it('does not skip sets in a 2-set draw format (every set counts)', () => {
    const draws: TournamentSettings = { ...group, numberOfSets: 2, allowMatchDraws: true };
    const result = validateMatchSets([set(15, 10), set(12, 12)], draws);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(['Set 2: Scores cannot be tied']);
  });
});

describe('validateMatchSets with a stale killGamePoints on a best of 3', () => {
  const stale: TournamentSettings = {
    ...baseSettings, pointsPerSet: 15, deuceRule: 'no_deuce', allowMatchDraws: false, killGamePoints: 3,
  };
  const set = (a: number, b: number): SetScore => ({ pair1Points: a, pair2Points: b, isComplete: false });

  it('accepts a 2-0 with set 3 left empty', () => {
    expect(validateMatchSets([set(15, 9), set(15, 11), set(0, 0)], stale)).toEqual({ valid: true, errors: [] });
  });

  it('accepts 1-1 then a full third set to 15 (not capped at 3)', () => {
    expect(validateMatchSets([set(15, 9), set(7, 15), set(15, 12)], stale).valid).toBe(true);
  });

  it('judges set 3 as a normal set: 16-12 is rejected as "Set 3", never as "Kill Game"', () => {
    const result = validateMatchSets([set(15, 9), set(7, 15), set(16, 12)], stale);
    expect(result.valid).toBe(false);
    expect(result.errors.join(' ')).toMatch(/Set 3/);
    expect(result.errors.join(' ')).not.toMatch(/Kill/i);
  });

  it('validating already-normalised settings again keeps the real kill game', () => {
    const normalized = normalizeScoringSettings(killGameSettings);
    const sets = [set(15, 9), set(7, 15), set(6, 3)];
    expect(validateMatchSets(sets, normalized)).toEqual(validateMatchSets(sets, killGameSettings));
    expect(validateMatchSets(sets, normalized).valid).toBe(false);
  });
});
