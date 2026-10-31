import { describe, expect, it } from 'vitest';
import {
  buildKnockoutSettings,
  canOfferPlate,
  DEFAULT_PLATE_FORM,
  estimateGroupSizes,
  plateFormFromKnockout,
  plateMaxRankForScope,
  previewPlateSplit,
} from '../plateSettings';
import { getPlateGenerationSettings, isPlateEnabled } from '../plateBracket';
import type { Tournament } from '../../types';

const groupScoring = { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard' as const, killGamePoints: undefined };

describe('plate settings mapping', () => {
  it('offers the plate only for pool_to_bracket with a real bracket knockout', () => {
    expect(canOfferPlate('pool_to_bracket', 'bracket')).toBe(true);
    expect(canOfferPlate('pool_to_bracket', undefined)).toBe(true);
    expect(canOfferPlate('pool_to_bracket', 'round_robin_points')).toBe(false);
    expect(canOfferPlate('pool_to_round_robin_playoff', 'bracket')).toBe(false);
    expect(canOfferPlate('single_elimination', 'bracket')).toBe(false);
  });

  it('round-trips the form through knockoutSettings and drives the engine', () => {
    const form = { enabled: true, label: ' Silver ', scope: 'next' as const, thirdPlace: false };
    const ks = buildKnockoutSettings(undefined, form, groupScoring, 2)!;
    expect(ks).toMatchObject({ plateEnabled: true, plateLabel: 'Silver', plateMaxRank: 4, plateThirdPlacePlayoff: false });
    expect(plateFormFromKnockout(ks)).toEqual({ enabled: true, label: 'Silver', scope: 'next', thirdPlace: false });

    const tournament = {
      format: 'pool_to_bracket',
      settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, knockoutSettings: ks },
    } as unknown as Tournament;
    expect(isPlateEnabled(tournament)).toBe(true);
    expect(getPlateGenerationSettings(tournament)).toEqual({ enabled: true, maxRank: 4, thirdPlacePlayoff: false });
  });

  it('persists plateEnabled even when there is no Finals-scoring card, mirroring group scoring', () => {
    const ks = buildKnockoutSettings(undefined, { ...DEFAULT_PLATE_FORM, enabled: true }, { ...groupScoring, killGamePoints: undefined }, 1)!;
    expect(ks).toEqual({
      pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard',
      plateEnabled: true, plateThirdPlacePlayoff: true,
    });
  });

  it('mirrors killGamePoints only for the 2-game format, never from a stale best-of-3 value', () => {
    const plate = { ...DEFAULT_PLATE_FORM, enabled: true };
    expect(buildKnockoutSettings(undefined, plate, { ...groupScoring, numberOfSets: 2, killGamePoints: 5 }, 1)!.killGamePoints).toBe(5);
    expect(buildKnockoutSettings(undefined, plate, { ...groupScoring, numberOfSets: 3, killGamePoints: 3 }, 1)!.killGamePoints).toBeUndefined();
  });

  it('keeps Finals scoring and adds plate fields when both are present', () => {
    const finals = { pointsPerSet: 15, numberOfSets: 1, deuceRule: 'no_deuce' as const };
    const ks = buildKnockoutSettings(finals, { ...DEFAULT_PLATE_FORM, enabled: true, label: 'Plate' }, groupScoring, 1)!;
    expect(ks).toMatchObject({ pointsPerSet: 15, deuceRule: 'no_deuce', plateEnabled: true });
    expect(ks.plateLabel).toBeUndefined();
    expect(ks.plateMaxRank).toBeUndefined();
  });

  it('writes no plate keys when disabled, and nothing at all without finals scoring', () => {
    expect(buildKnockoutSettings(undefined, DEFAULT_PLATE_FORM, groupScoring, 1)).toBeUndefined();
    const finals = { pointsPerSet: 15, numberOfSets: 1, deuceRule: 'standard' as const };
    expect(buildKnockoutSettings(finals, DEFAULT_PLATE_FORM, groupScoring, 1)).toEqual(finals);
  });

  it('maps "next group places" to 2x the advancing count', () => {
    expect(plateMaxRankForScope('all', 2)).toBeUndefined();
    expect(plateMaxRankForScope('next', 1)).toBe(2);
    expect(plateMaxRankForScope('next', 2)).toBe(4);
  });
});

describe('plate preview', () => {
  it('splits groups evenly and counts main vs plate', () => {
    expect(estimateGroupSizes(9, 2)).toEqual([5, 4]);
    expect(previewPlateSplit([4, 4], 2)).toEqual({ main: 4, plate: 4, eliminated: 0, groups: 2 });
    expect(previewPlateSplit([5, 4], 2)).toEqual({ main: 4, plate: 5, eliminated: 0, groups: 2 });
  });

  it('applies the next-places cap and wildcards', () => {
    expect(previewPlateSplit([5, 5], 2, { plateMaxRank: 4 })).toEqual({ main: 4, plate: 4, eliminated: 2, groups: 2 });
    expect(previewPlateSplit([4, 4], 2, { wildcardAdvancers: 1 })).toMatchObject({ main: 5, plate: 3 });
  });

  it('returns nothing to preview without groups', () => {
    expect(estimateGroupSizes(8, 0)).toEqual([]);
  });
});

describe('plate winner takes 3rd place', () => {
  it('round-trips through the form and drops the plate third-place match', async () => {
    const { plateWinnerTakesThird } = await import('../plateBracket');
    const { DEFAULT_PLATE_FORM, plateFieldsFromForm, plateFormFromKnockout } = await import('../plateSettings');
    const form = { ...DEFAULT_PLATE_FORM, enabled: true, winnerTakesThird: true };
    const fields = plateFieldsFromForm(form, 2);
    expect(fields).toMatchObject({ plateEnabled: true, plateWinnerTakesThird: true });
    expect(plateFormFromKnockout({ pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce', ...fields }).winnerTakesThird).toBe(true);
    const t = { format: 'pool_to_bracket' as const, settings: { pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce' as const, pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, knockoutFormat: 'bracket' as const, knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' as const, ...fields } } };
    expect(plateWinnerTakesThird(t)).toBe(true);
    expect(getPlateGenerationSettings(t).thirdPlacePlayoff).toBe(false);
    // switched off: no key stored, plate keeps its own third-place match
    expect(plateFieldsFromForm({ ...form, winnerTakesThird: false }, 2)).not.toHaveProperty('plateWinnerTakesThird');
  });
});
