import { describe, expect, it } from 'vitest';
import type { GroupStanding } from '../../types';
import { generateKnockoutStage } from '../plateBracket';

function standing(pairId: string, rank: number): GroupStanding {
  return {
    pairId, teamName: pairId, played: 2, wins: 3 - rank, losses: rank - 1, setsWon: 2, setsLost: 1, setDifference: 1,
    pointsFor: 40, pointsAgainst: 35, pointDifference: 5, rank, qualified: false,
  };
}
const groupsOf = (names: string[], size: number) =>
  new Map(names.map((g) => [g, Array.from({ length: size }, (_, i) => standing(`${g}${i + 1}`, i + 1))]));

describe('"Plate winner takes 3rd place" without a Plate bracket', () => {
  const plate = { enabled: true, maxRank: 4, thirdPlacePlayoff: false, winnerTakesThird: true };

  it('keeps the main third-place match when no Plate can be built (everybody qualifies)', () => {
    // 2 groups x 2, both advance: nobody is left for a Plate.
    const stage = generateKnockoutStage('t', groupsOf(['A', 'B'], 2), ['A', 'B'], true, 2, { plate });
    expect(stage.plateBracket).toBeUndefined();
    expect(stage.bracket.slots.some((s) => s.stage === 'third_place')).toBe(true);
  });

  it('drops the main third-place match when a Plate exists to award 3rd place', () => {
    const stage = generateKnockoutStage('t', groupsOf(['A', 'B'], 4), ['A', 'B'], true, 2, { plate });
    expect(stage.plateBracket).toBeDefined();
    expect(stage.bracket.slots.some((s) => s.stage === 'third_place')).toBe(false);
    expect(stage.plateBracket!.slots.some((s) => s.stage === 'third_place')).toBe(false);
  });

  it('still honours "no third-place match" when the organiser turned it off', () => {
    const stage = generateKnockoutStage('t', groupsOf(['A', 'B'], 2), ['A', 'B'], false, 2, { plate });
    expect(stage.bracket.slots.some((s) => s.stage === 'third_place')).toBe(false);
  });
});
