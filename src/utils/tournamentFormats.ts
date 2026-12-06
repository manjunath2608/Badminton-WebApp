import { EventMode, KnockoutFormat, TournamentFormat } from '../types';

export function getMinimumTeamsForFormat(format: TournamentFormat | undefined): number {
  if (format === 'single_elimination' || format === 'round_robin') return 2;
  return 3;
}

export function getDefaultKnockoutFormatForCourts(
  eventMode: EventMode | undefined,
  courtCount: number
): KnockoutFormat {
  if (eventMode === 'shuttle_smashers' && courtCount % 2 === 1) {
    return 'round_robin_points';
  }
  return 'bracket';
}

export function formatUsesGroups(format: TournamentFormat | undefined): boolean {
  return format === 'pool_to_bracket'
    || format === 'round_robin'
    || format === 'pool_to_round_robin_playoff';
}

export function formatUsesGroupQualifiers(format: TournamentFormat | undefined): boolean {
  return format === 'pool_to_bracket' || format === 'pool_to_round_robin_playoff';
}

export function formatUsesKnockoutSettings(format: TournamentFormat | undefined): boolean {
  return format === 'pool_to_bracket' || format === 'pool_to_round_robin_playoff';
}

export function normalizeFormatForSetup(
  format: TournamentFormat | undefined,
  knockoutFormat: KnockoutFormat | undefined
): { format: TournamentFormat; knockoutFormat: KnockoutFormat } {
  if (format === 'pool_to_round_robin_playoff') {
    return { format: 'pool_to_bracket', knockoutFormat: 'round_robin_points' };
  }

  return {
    format: format || 'pool_to_bracket',
    knockoutFormat: knockoutFormat || 'bracket',
  };
}

export function shouldUseRoundRobinKnockout(
  format: TournamentFormat | undefined,
  knockoutFormat: KnockoutFormat | undefined,
  courtCount: number,
  groupCount: number,
  advancersPerGroup: number,
  hasExistingPool = false
): boolean {
  if (format === 'pool_to_round_robin_playoff') return true;
  if (knockoutFormat === 'round_robin_points') return true;
  return (!knockoutFormat || hasExistingPool) && courtCount === 3 && groupCount === 3 && advancersPerGroup === 1;
}
