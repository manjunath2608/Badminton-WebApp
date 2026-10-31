import { describe, it, expect } from 'vitest';
import { describeScoringFormat } from '../scoreMessages';
import { getForfeitScoring } from '../forfeitScoring';
import { formatSetLabel } from '../../formatters';
import type { Match, TournamentSettings } from '../../../types';

const base: TournamentSettings = {
  pointsPerSet: 15,
  numberOfSets: 3,
  deuceRule: 'no_deuce',
  allowMatchDraws: false,
  pairsAdvancingPerGroup: 2,
  thirdPlacePlayoff: true,
};

const match = (stage: Match['stage']) => ({ stage } as Match);

describe('describeScoringFormat', () => {
  it('a best of 3 with a stale killGamePoints is described as best of 3, not a tiebreaker', () => {
    expect(describeScoringFormat({ ...base, killGamePoints: 3 })).toBe('15 pts, no deuce, best of 3');
  });

  it('the stored 2-game no-draw format is described with its tiebreaker (raw and normalised input)', () => {
    expect(describeScoringFormat({ ...base, numberOfSets: 2, killGamePoints: 5 })).toBe('15 pts, no deuce, best of 2 games + 5-point tiebreaker');
  });

  it('draws allowed and single set are unchanged', () => {
    expect(describeScoringFormat({ ...base, numberOfSets: 2, allowMatchDraws: true, killGamePoints: 3 })).toBe('15 pts, no deuce, 2 games, draws allowed');
    expect(describeScoringFormat({ ...base, numberOfSets: 1 })).toBe('15 pts, no deuce, single set');
  });
});

describe('getForfeitScoring', () => {
  it('a walkover in a best of 3 (stale kill-game value) needs 2 sets at the right points', () => {
    expect(getForfeitScoring(match('group'), { ...base, killGamePoints: 3 })).toEqual({ setsToWin: 2, pointsPerSet: 15 });
  });

  it('a knockout walkover uses the knockout rules, not the group stale value', () => {
    const settings: TournamentSettings = {
      ...base,
      killGamePoints: 3,
      knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' },
    };
    expect(getForfeitScoring(match('semifinal'), settings)).toEqual({ setsToWin: 2, pointsPerSet: 21 });
  });

  it('the 2-game kill-game format still needs 2 sets', () => {
    expect(getForfeitScoring(match('group'), { ...base, numberOfSets: 2 })).toEqual({ setsToWin: 2, pointsPerSet: 15 });
  });
});

describe('formatSetLabel', () => {
  it('only labels set 3 as the kill game when a kill-game value is passed', () => {
    expect(formatSetLabel(2)).toBe('Set 3');
    expect(formatSetLabel(2, undefined)).toBe('Set 3');
    expect(formatSetLabel(2, 3)).toMatch(/KILL GAME/);
    expect(formatSetLabel(1, 3)).toBe('Set 2');
  });
});
