import { KnockoutFormat, TournamentFormat } from '../types';

export function shouldUseRoundRobinKnockout(
  format: TournamentFormat | undefined,
  knockoutFormat: KnockoutFormat | undefined,
  courtCount: number,
  groupCount: number,
  advancersPerGroup: number
): boolean {
  if (format === 'pool_to_round_robin_playoff') return true;
  if (knockoutFormat === 'round_robin_points') return true;
  return courtCount === 3 && groupCount === 3 && advancersPerGroup === 1;
}
