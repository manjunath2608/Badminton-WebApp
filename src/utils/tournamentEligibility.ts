import { GroupStanding, Pair } from '../types';

export function getCompetingPairs(pairs: Pair[]): Pair[] {
  return pairs.filter((pair) => pair.isActive !== false && !pair.withdrawnAt);
}

export function getWithdrawnPairIds(pairs: Pair[]): Set<string> {
  return new Set(pairs.filter((pair) => !!pair.withdrawnAt).map((pair) => pair.id));
}

export function removeWithdrawnFromStandings(
  standings: GroupStanding[],
  withdrawnPairIds: Set<string>,
  pairsAdvancing: number,
  wildcardPairIds: Set<string> = new Set()
): GroupStanding[] {
  return standings
    .filter((standing) => !withdrawnPairIds.has(standing.pairId))
    .map((standing, index) => ({
      ...standing,
      rank: index + 1,
      qualified: index < pairsAdvancing || wildcardPairIds.has(standing.pairId),
    }));
}
