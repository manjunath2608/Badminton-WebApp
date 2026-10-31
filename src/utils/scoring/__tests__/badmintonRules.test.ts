import { describe, it, expect } from 'vitest';
import { validateSetScore, isSetComplete, calculateMatchScore, isKillGameSet, normalizeScoringSettings, usesKillGameFormat } from '../badmintonRules';
import { TournamentSettings } from '../../../types';

const defaultSettings: TournamentSettings = {
  pointsPerSet: 21,
  numberOfSets: 3,
  deuceRule: 'standard',
  pairsAdvancingPerGroup: 1,
  thirdPlacePlayoff: true,
};

const noDeuce: TournamentSettings = { ...defaultSettings, deuceRule: 'no_deuce' };

// The real "2 games + kill game" format: stored as numberOfSets 2, normalised for the engine.
const killGameSettings: TournamentSettings = normalizeScoringSettings({
  ...defaultSettings,
  numberOfSets: 2,
  allowMatchDraws: false,
  killGamePoints: 3,
});

const shuttleSettings: TournamentSettings = normalizeScoringSettings({
  pointsPerSet: 15,
  numberOfSets: 2,
  deuceRule: 'no_deuce',
  allowMatchDraws: false,
  pairsAdvancingPerGroup: 1,
  thirdPlacePlayoff: true,
  killGamePoints: 3,
});

// The live Shuttle Smashers (31 Oct 2026) shape: best of 3 with a STALE killGamePoints left behind.
const staleBestOfThree: TournamentSettings = {
  pointsPerSet: 15,
  numberOfSets: 3,
  deuceRule: 'no_deuce',
  allowMatchDraws: false,
  killGamePoints: 3,
  pairsAdvancingPerGroup: 2,
  thirdPlacePlayoff: true,
};

describe('validateSetScore', () => {
  it('rejects negative points', () => {
    expect(validateSetScore(-1, 10, defaultSettings).valid).toBe(false);
    expect(validateSetScore(10, -5, defaultSettings).valid).toBe(false);
  });

  it('accepts valid standard scores', () => {
    expect(validateSetScore(21, 18, defaultSettings).valid).toBe(true);
    expect(validateSetScore(15, 21, defaultSettings).valid).toBe(true);
  });

  it('accepts valid deuce scores', () => {
    expect(validateSetScore(23, 21, defaultSettings).valid).toBe(true);
    expect(validateSetScore(25, 23, defaultSettings).valid).toBe(true);
  });

  it('accepts cap score 30-29', () => {
    expect(validateSetScore(30, 29, defaultSettings).valid).toBe(true);
  });

  it('uses custom deuce caps from tournament settings', () => {
    const cappedAt25: TournamentSettings = { ...defaultSettings, deuceCap: 25 };
    expect(validateSetScore(25, 24, cappedAt25).valid).toBe(true);
    expect(validateSetScore(26, 24, cappedAt25).valid).toBe(false);
    expect(isSetComplete({ pair1Points: 25, pair2Points: 24, isComplete: false }, cappedAt25)).toBe(true);
  });

  it('rejects scores above cap', () => {
    expect(validateSetScore(31, 29, defaultSettings).valid).toBe(false);
  });

  it('no-deuce mode: rejects scores above target', () => {
    expect(validateSetScore(22, 20, noDeuce).valid).toBe(false);
  });

  it('no-deuce mode: accepts target as max', () => {
    expect(validateSetScore(21, 19, noDeuce).valid).toBe(true);
  });

  it('kill game: validates within kill game points', () => {
    expect(validateSetScore(3, 1, killGameSettings, 2).valid).toBe(true);
    expect(validateSetScore(4, 1, killGameSettings, 2).valid).toBe(false);
  });
});

describe('isSetComplete', () => {
  it('returns true when target reached', () => {
    expect(isSetComplete({ pair1Points: 21, pair2Points: 18, isComplete: false }, defaultSettings)).toBe(true);
  });

  it('returns false when in progress', () => {
    expect(isSetComplete({ pair1Points: 15, pair2Points: 12, isComplete: false }, defaultSettings)).toBe(false);
  });

  it('deuce: requires 2-point lead', () => {
    expect(isSetComplete({ pair1Points: 21, pair2Points: 20, isComplete: false }, defaultSettings)).toBe(false);
    expect(isSetComplete({ pair1Points: 22, pair2Points: 20, isComplete: false }, defaultSettings)).toBe(true);
  });

  it('kill game: first to target wins', () => {
    expect(isSetComplete({ pair1Points: 3, pair2Points: 1, isComplete: false }, killGameSettings, 2)).toBe(true);
    expect(isSetComplete({ pair1Points: 2, pair2Points: 1, isComplete: false }, killGameSettings, 2)).toBe(false);
  });
});

describe('isKillGameSet', () => {
  it('only index 2 with kill game format', () => {
    expect(isKillGameSet(0, killGameSettings)).toBe(false);
    expect(isKillGameSet(1, killGameSettings)).toBe(false);
    expect(isKillGameSet(2, killGameSettings)).toBe(true);
    expect(isKillGameSet(2, defaultSettings)).toBe(false);
  });
});

describe('calculateMatchScore', () => {
  it('calculates complete match (2-0 in best of 3)', () => {
    const sets = [
      { pair1Points: 21, pair2Points: 15, isComplete: false },
      { pair1Points: 21, pair2Points: 18, isComplete: false },
      { pair1Points: 0, pair2Points: 0, isComplete: false },
    ];
    const result = calculateMatchScore(sets, 'p1', 'p2', defaultSettings);
    expect(result.isComplete).toBe(true);
    expect(result.winnerId).toBe('p1');
    expect(result.setsWonByPair1).toBe(2);
    expect(result.setsWonByPair2).toBe(0);
    expect(result.sets).toHaveLength(2);
  });

  it('ignores extra sets after a best-of-3 match is already decided', () => {
    const sets = [
      { pair1Points: 10, pair2Points: 15, isComplete: false },
      { pair1Points: 12, pair2Points: 15, isComplete: false },
      { pair1Points: 12, pair2Points: 15, isComplete: false },
    ];

    const result = calculateMatchScore(sets, 'p1', 'p2', shuttleSettings);

    expect(result.isComplete).toBe(true);
    expect(result.winnerId).toBe('p2');
    expect(result.setsWonByPair1).toBe(0);
    expect(result.setsWonByPair2).toBe(2);
    expect(result.sets).toHaveLength(2);
  });

  it('requires the kill game when 15-point games are split 1-1', () => {
    const withoutKillGame = calculateMatchScore(
      [
        { pair1Points: 15, pair2Points: 10, isComplete: false },
        { pair1Points: 12, pair2Points: 15, isComplete: false },
        { pair1Points: 0, pair2Points: 0, isComplete: false },
      ],
      'p1',
      'p2',
      shuttleSettings
    );
    expect(withoutKillGame.isComplete).toBe(false);

    const withKillGame = calculateMatchScore(
      [
        { pair1Points: 15, pair2Points: 10, isComplete: false },
        { pair1Points: 12, pair2Points: 15, isComplete: false },
        { pair1Points: 3, pair2Points: 1, isComplete: false },
      ],
      'p1',
      'p2',
      shuttleSettings
    );
    expect(withKillGame.isComplete).toBe(true);
    expect(withKillGame.winnerId).toBe('p1');
    expect(withKillGame.sets).toHaveLength(3);
  });

  it('calculates match with split sets', () => {
    const sets = [
      { pair1Points: 21, pair2Points: 15, isComplete: false },
      { pair1Points: 15, pair2Points: 21, isComplete: false },
      { pair1Points: 21, pair2Points: 18, isComplete: false },
    ];
    const result = calculateMatchScore(sets, 'p1', 'p2', defaultSettings);
    expect(result.isComplete).toBe(true);
    expect(result.winnerId).toBe('p1');
    expect(result.setsWonByPair1).toBe(2);
  });

  it('calculates total points correctly', () => {
    const sets = [
      { pair1Points: 21, pair2Points: 15, isComplete: false },
      { pair1Points: 18, pair2Points: 21, isComplete: false },
      { pair1Points: 0, pair2Points: 0, isComplete: false },
    ];
    const result = calculateMatchScore(sets, 'p1', 'p2', defaultSettings);
    expect(result.totalPointsPair1).toBe(39);
    expect(result.totalPointsPair2).toBe(36);
  });

  it('single set format completes after one set', () => {
    const singleSetSettings: TournamentSettings = { ...defaultSettings, numberOfSets: 1 };
    const sets = [{ pair1Points: 21, pair2Points: 15, isComplete: false }];
    const result = calculateMatchScore(sets, 'p1', 'p2', singleSetSettings);
    expect(result.isComplete).toBe(true);
    expect(result.winnerId).toBe('p1');
  });

  it('allows a completed 2-game draw when match draws are enabled', () => {
    const drawSettings: TournamentSettings = {
      ...defaultSettings,
      numberOfSets: 2,
      deuceRule: 'no_deuce',
      allowMatchDraws: true,
      killGamePoints: undefined,
    };

    const result = calculateMatchScore(
      [
        { pair1Points: 21, pair2Points: 18, isComplete: false },
        { pair1Points: 19, pair2Points: 21, isComplete: false },
      ],
      'p1',
      'p2',
      drawSettings
    );

    expect(result.isComplete).toBe(true);
    expect(result.winnerId).toBeUndefined();
    expect(result.setsWonByPair1).toBe(1);
    expect(result.setsWonByPair2).toBe(1);
  });
});

describe('normalizeScoringSettings', () => {
  it('upgrades 2 sets without draws to 3 sets with a kill game', () => {
    const stored: TournamentSettings = {
      ...defaultSettings,
      numberOfSets: 2,
      allowMatchDraws: false,
      killGamePoints: undefined,
    };

    const normalized = normalizeScoringSettings(stored);
    expect(normalized.numberOfSets).toBe(3);
    expect(normalized.killGamePoints).toBe(3);
    // Other settings are preserved
    expect(normalized.pointsPerSet).toBe(stored.pointsPerSet);
    expect(normalized.deuceRule).toBe(stored.deuceRule);
    // Input is not mutated
    expect(stored.numberOfSets).toBe(2);
  });

  it('keeps a configured killGamePoints when upgrading', () => {
    const stored: TournamentSettings = {
      ...defaultSettings,
      numberOfSets: 2,
      allowMatchDraws: false,
      killGamePoints: 5,
    };

    expect(normalizeScoringSettings(stored).killGamePoints).toBe(5);
  });

  it('returns 2-set draw-enabled settings unchanged', () => {
    const stored: TournamentSettings = {
      ...defaultSettings,
      numberOfSets: 2,
      allowMatchDraws: true,
    };

    expect(normalizeScoringSettings(stored)).toBe(stored);
  });

  it('returns 1, 3, and 5 set settings unchanged', () => {
    [1, 3, 5].forEach((numberOfSets) => {
      const stored: TournamentSettings = { ...defaultSettings, numberOfSets };
      expect(normalizeScoringSettings(stored)).toBe(stored);
    });
  });
});

describe('best of 3 with a stale killGamePoints is a plain best of 3 (never a kill game)', () => {
  const set = (a: number, b: number) => ({ pair1Points: a, pair2Points: b, isComplete: false });
  const normalized = normalizeScoringSettings(staleBestOfThree);

  it('strips the stale value and does not mark a kill-game format', () => {
    expect(normalized.killGamePoints).toBeUndefined();
    expect(normalized.killGameFormat).toBeUndefined();
    expect(normalized.numberOfSets).toBe(3);
    expect(usesKillGameFormat(normalized)).toBe(false);
    expect(isKillGameSet(2, normalized)).toBe(false);
    // Input is never mutated.
    expect(staleBestOfThree.killGamePoints).toBe(3);
  });

  it('the engine gives the same answer for raw and normalised settings', () => {
    const sets = [set(15, 10), set(8, 15), set(15, 12)];
    expect(calculateMatchScore(sets, 'a', 'b', staleBestOfThree)).toEqual(calculateMatchScore(sets, 'a', 'b', normalized));
  });

  it('a 2-0 with an empty set 3 completes', () => {
    const r = calculateMatchScore([set(15, 10), set(15, 8), set(0, 0)], 'a', 'b', normalized);
    expect(r.isComplete).toBe(true);
    expect(r.winnerId).toBe('a');
    expect([r.setsWonByPair1, r.setsWonByPair2]).toEqual([2, 0]);
    expect(r.sets).toHaveLength(2);
  });

  it('1-1 then a full third set to 15 completes with the right winner', () => {
    const r = calculateMatchScore([set(15, 10), set(8, 15), set(15, 12)], 'a', 'b', normalized);
    expect(r.isComplete).toBe(true);
    expect(r.winnerId).toBe('a');
    expect([r.setsWonByPair1, r.setsWonByPair2]).toEqual([2, 1]);
    expect(r.sets).toHaveLength(3);
    expect(r.sets[2].isKillGame).toBe(false);
    expect(r.totalPointsPair1).toBe(38);
    expect(r.totalPointsPair2).toBe(37);
  });

  it('1-1 then an unfinished third set (3-1) is NOT complete', () => {
    const r = calculateMatchScore([set(15, 10), set(8, 15), set(3, 1)], 'a', 'b', normalized);
    expect(r.isComplete).toBe(false);
    expect(r.winnerId).toBeUndefined();
  });

  it('set 3 validates against the full 15 points, not a 3-point kill game', () => {
    expect(validateSetScore(15, 12, normalized, 2).valid).toBe(true);
    expect(validateSetScore(14, 12, normalized, 2).valid).toBe(true); // still in progress
    expect(validateSetScore(16, 12, normalized, 2).valid).toBe(false); // no_deuce cap is 15
  });

  it('also holds for best of 5, 1 set and 2 games with draws', () => {
    for (const patch of [{ numberOfSets: 5 }, { numberOfSets: 1 }, { numberOfSets: 2, allowMatchDraws: true }]) {
      const n = normalizeScoringSettings({ ...staleBestOfThree, ...patch });
      expect(n.killGamePoints).toBeUndefined();
      expect(usesKillGameFormat(n)).toBe(false);
      expect(n.numberOfSets).toBe(patch.numberOfSets);
    }
  });
});

describe('the real 2-games + kill-game format is unchanged', () => {
  const set = (a: number, b: number) => ({ pair1Points: a, pair2Points: b, isComplete: false });

  it('numberOfSets 2 without draws is marked as the kill-game format', () => {
    const n = normalizeScoringSettings({ ...staleBestOfThree, numberOfSets: 2 });
    expect(n.numberOfSets).toBe(3);
    expect(n.killGamePoints).toBe(3);
    expect(n.killGameFormat).toBe(true);
    expect(usesKillGameFormat(n)).toBe(true);
    expect(isKillGameSet(2, n)).toBe(true);
    expect(isKillGameSet(1, n)).toBe(false);
  });

  it('normalising twice gives the same result (pages normalise, then validation normalises again)', () => {
    const once = normalizeScoringSettings({ ...staleBestOfThree, numberOfSets: 2, killGamePoints: 5 });
    const twice = normalizeScoringSettings(once);
    expect(twice).toBe(once);
    expect(twice.killGamePoints).toBe(5);
    expect(usesKillGameFormat(twice)).toBe(true);
  });

  it('1-1 needs a kill game to 3; a 2-0 needs no third set', () => {
    const n = normalizeScoringSettings({ ...staleBestOfThree, numberOfSets: 2 });
    expect(calculateMatchScore([set(15, 10), set(15, 8), set(0, 0)], 'a', 'b', n).isComplete).toBe(true);
    expect(calculateMatchScore([set(15, 10), set(8, 15), set(0, 0)], 'a', 'b', n).isComplete).toBe(false);
    const kill = calculateMatchScore([set(15, 10), set(8, 15), set(3, 1)], 'a', 'b', n);
    expect(kill.isComplete).toBe(true);
    expect(kill.winnerId).toBe('a');
    expect(kill.sets[2].isKillGame).toBe(true);
    expect(validateSetScore(4, 1, n, 2).valid).toBe(false);
  });
});
