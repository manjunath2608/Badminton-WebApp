/**
 * Plate bracket setup helpers shared by TournamentSetupPage and CategoryEditor.
 *
 * Plate settings live on `settings.knockoutSettings` (plateEnabled / plateLabel / plateMaxRank /
 * plateThirdPlacePlayoff). The Setup page used to build knockoutSettings only when the "Finals
 * scoring" card was visible and field by field, which dropped plate fields. These helpers keep one
 * definition of how the form maps to the stored shape.
 */
import type { TournamentFormat, TournamentSettings } from '../types';
import { DEFAULT_PLATE_LABEL } from './plateBracket';

type KnockoutSettings = NonNullable<TournamentSettings['knockoutSettings']>;

export type PlateScope = 'all' | 'next';

export interface PlateFormState {
  enabled: boolean;
  label: string;
  scope: PlateScope;
  thirdPlace: boolean;
  /** The plate winner is the event's 3rd place (no third-place match in either bracket). */
  winnerTakesThird?: boolean;
}

export const DEFAULT_PLATE_FORM: PlateFormState = {
  enabled: false,
  label: DEFAULT_PLATE_LABEL,
  scope: 'all',
  thirdPlace: true,
};

/** Plate is a pool_to_bracket feature with a real bracket knockout (mirrors isPlateEnabled minus the toggle). */
export function canOfferPlate(
  format: TournamentFormat | undefined,
  knockoutFormat: TournamentSettings['knockoutFormat'] | undefined
): boolean {
  if (format && format !== 'pool_to_bracket') return false;
  return knockoutFormat !== 'round_robin_points';
}

/** With N teams advancing per group, "the next group places" are ranks N+1..2N. */
export function plateMaxRankForScope(scope: PlateScope, advancingPerGroup: number): number | undefined {
  if (scope === 'all') return undefined;
  return Math.max(1, advancingPerGroup) * 2;
}

export function plateFormFromKnockout(knockout: Partial<KnockoutSettings> | undefined): PlateFormState {
  return {
    enabled: knockout?.plateEnabled === true,
    label: knockout?.plateLabel?.trim() || DEFAULT_PLATE_LABEL,
    scope: knockout?.plateMaxRank && knockout.plateMaxRank > 0 ? 'next' : 'all',
    thirdPlace: knockout?.plateThirdPlacePlayoff !== false,
    ...(knockout?.plateWinnerTakesThird === true ? { winnerTakesThird: true } : {}),
  };
}

/** Plate-only fields to merge into a knockoutSettings object. Disabled = no plate keys at all. */
export function plateFieldsFromForm(
  form: PlateFormState,
  advancingPerGroup: number
): Pick<KnockoutSettings, 'plateEnabled' | 'plateLabel' | 'plateMaxRank' | 'plateThirdPlacePlayoff' | 'plateWinnerTakesThird'> | Record<string, never> {
  if (!form.enabled) return {};
  const label = form.label.trim();
  const maxRank = plateMaxRankForScope(form.scope, advancingPerGroup);
  return {
    plateEnabled: true,
    ...(label && label !== DEFAULT_PLATE_LABEL ? { plateLabel: label } : {}),
    ...(maxRank ? { plateMaxRank: maxRank } : {}),
    plateThirdPlacePlayoff: form.thirdPlace,
    ...(form.winnerTakesThird ? { plateWinnerTakesThird: true } : {}),
  };
}

/**
 * Build the knockoutSettings object to persist.
 * - `finals` is the Finals scoring (only edited when the format shows the finals card); when absent
 *   but the plate is on, scoring mirrors the group-stage rules so the object stays valid. The engine
 *   reads plateEnabled from here even when no custom finals scoring exists.
 * - Returns undefined when there is neither finals scoring nor a plate.
 */
export function buildKnockoutSettings(
  finals: Omit<KnockoutSettings, 'plateEnabled' | 'plateLabel' | 'plateMaxRank' | 'plateThirdPlacePlayoff' | 'plateWinnerTakesThird'> | undefined,
  plate: PlateFormState | undefined,
  groupSettings: Pick<TournamentSettings, 'pointsPerSet' | 'numberOfSets' | 'deuceRule' | 'deuceCap' | 'killGamePoints'>,
  advancingPerGroup: number
): KnockoutSettings | undefined {
  const plateFields = plate ? plateFieldsFromForm(plate, advancingPerGroup) : {};
  const hasPlate = 'plateEnabled' in plateFields;
  if (!finals && !hasPlate) return undefined;
  const scoring = finals ?? {
    pointsPerSet: groupSettings.pointsPerSet,
    numberOfSets: groupSettings.numberOfSets,
    deuceRule: groupSettings.deuceRule,
    ...(groupSettings.deuceCap ? { deuceCap: groupSettings.deuceCap } : {}),
    // Only the 2-game format has a kill game; copying a stale value would make set 3 of a best of 3 one.
    ...(groupSettings.numberOfSets === 2 && groupSettings.killGamePoints ? { killGamePoints: groupSettings.killGamePoints } : {}),
  };
  return { ...scoring, ...plateFields };
}

export interface PlatePreview {
  main: number;
  plate: number;
  /** Teams that are out after the groups (outside the plate when scope is "next"). */
  eliminated: number;
  groups: number;
}

/** Even split of N teams into G groups (the generator snakes teams, so sizes differ by at most 1). */
export function estimateGroupSizes(teamCount: number, groupCount: number): number[] {
  if (teamCount <= 0 || groupCount <= 0) return [];
  const base = Math.floor(teamCount / groupCount);
  const extra = teamCount % groupCount;
  return Array.from({ length: groupCount }, (_, i) => base + (i < extra ? 1 : 0));
}

/** How many teams would land in the main knockout vs the Plate, given group sizes. */
export function previewPlateSplit(
  groupSizes: number[],
  advancingPerGroup: number,
  options: { wildcardAdvancers?: number; plateMaxRank?: number } = {}
): PlatePreview {
  const advancing = Math.max(1, advancingPerGroup);
  const maxRank = options.plateMaxRank && options.plateMaxRank > 0 ? options.plateMaxRank : Infinity;
  const total = groupSizes.reduce((sum, n) => sum + n, 0);
  const baseMain = groupSizes.reduce((sum, n) => sum + Math.min(advancing, n), 0);
  const wildcards = Math.min(Math.max(0, options.wildcardAdvancers || 0), total - baseMain);
  const main = baseMain + wildcards;
  // Wildcards come from the best remaining teams, so assume they leave the lowest plate ranks first.
  const eligible = groupSizes.reduce((sum, n) => sum + Math.max(0, Math.min(n, maxRank) - advancing), 0);
  const plate = Math.max(0, eligible - wildcards);
  return { main, plate, eliminated: Math.max(0, total - main - plate), groups: groupSizes.length };
}
