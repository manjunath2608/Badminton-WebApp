import { GroupStanding, Pair } from '../types';

export function getCompetingPairs(pairs: Pair[]): Pair[] {
  return pairs.filter((pair) => pair.isActive !== false && !pair.withdrawnAt);
}

export function getWithdrawnPairIds(pairs: Pair[]): Set<string> {
  return new Set(pairs.filter((pair) => !!pair.withdrawnAt).map((pair) => pair.id));
}

/**
 * Drop withdrawn teams from a group's standings: ranks close up and `qualified` is re-derived.
 * Tie diagnostics (`tieUnresolved` / `tiedWithRank`, set by calculateGroupStandings) are re-derived
 * too: a tie group keeps only its remaining members, is cleared when one is left, and its
 * `tiedWithRank` follows the closed-up ranks. Otherwise a tie that involved the withdrawn team, or sat
 * below it, would flag a cut-line tie that no longer exists (or miss one that now does).
 */
export function removeWithdrawnFromStandings<T extends GroupStanding>(
  standings: T[],
  withdrawnPairIds: Set<string>,
  pairsAdvancing: number,
  wildcardPairIds: Set<string> = new Set()
): T[] {
  type Tie = { tieUnresolved?: boolean; tiedWithRank?: number };
  const kept = standings.filter((standing) => !withdrawnPairIds.has(standing.pairId));
  const members = new Map<number, number[]>();
  kept.forEach((standing, index) => {
    const { tieUnresolved, tiedWithRank } = standing as Tie;
    if (tieUnresolved && tiedWithRank !== undefined) {
      members.set(tiedWithRank, [...(members.get(tiedWithRank) ?? []), index]);
    }
  });

  return kept.map((standing, index) => {
    const row = {
      ...standing,
      rank: index + 1,
      qualified: index < pairsAdvancing || wildcardPairIds.has(standing.pairId),
    } as T & Tie;
    const { tieUnresolved, tiedWithRank } = standing as Tie;
    if (tieUnresolved && tiedWithRank !== undefined) {
      const group = members.get(tiedWithRank) ?? [];
      if (group.length > 1) row.tiedWithRank = group[0] + 1;
      else {
        delete row.tieUnresolved;
        delete row.tiedWithRank;
      }
    }
    return row;
  });
}
