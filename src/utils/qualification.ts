import type { GroupStanding } from '../types';

export interface QualificationOptions {
  wildcardAdvancers?: number;
  qualifiedTeamsCount?: number;
}

/** Per-match value so candidates from groups of different sizes compare fairly. */
function perMatch(value: number, played: number): number {
  return played > 0 ? value / played : 0;
}

/**
 * Compare wildcard candidates across groups.
 * Groups can have different sizes, so raw totals (wins, set/point difference)
 * are normalized per match played before comparing.
 */
export function compareWildcardCandidates(a: GroupStanding, b: GroupStanding): number {
  if (a.rank !== b.rank) return a.rank - b.rank;

  const winRatioA = perMatch(a.wins, a.played);
  const winRatioB = perMatch(b.wins, b.played);
  if (winRatioB !== winRatioA) return winRatioB - winRatioA;

  const setDiffA = perMatch(a.setDifference, a.played);
  const setDiffB = perMatch(b.setDifference, b.played);
  if (setDiffB !== setDiffA) return setDiffB - setDiffA;

  const pointDiffA = perMatch(a.pointDifference, a.played);
  const pointDiffB = perMatch(b.pointDifference, b.played);
  if (pointDiffB !== pointDiffA) return pointDiffB - pointDiffA;

  const pointsForA = perMatch(a.pointsFor, a.played);
  const pointsForB = perMatch(b.pointsFor, b.played);
  if (pointsForB !== pointsForA) return pointsForB - pointsForA;

  return a.teamName.localeCompare(b.teamName);
}

export function getQualifiedPairIds(
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  pairsAdvancingPerGroup: number,
  options: QualificationOptions = {}
): string[] {
  const qualified: string[] = [];
  const alreadyQualified = new Set<string>();
  const baseLimitByGroup = new Map<string, number>();

  for (let rank = 0; rank < pairsAdvancingPerGroup; rank++) {
    for (const groupName of groupNames) {
      const standings = standingsByGroup.get(groupName);
      if (standings && standings.length > rank) {
        const pairId = standings[rank].pairId;
        qualified.push(pairId);
        alreadyQualified.add(pairId);
        baseLimitByGroup.set(groupName, rank + 1);
      }
    }
  }

  const requestedFieldSize = options.qualifiedTeamsCount || 0;
  const requestedWildcards = options.wildcardAdvancers || 0;
  const wildcardSlots = Math.max(0, Math.max(requestedWildcards, requestedFieldSize - qualified.length));

  if (wildcardSlots > 0) {
    const wildcardCandidates = groupNames
      .flatMap((groupName) => {
        const standings = standingsByGroup.get(groupName) || [];
        const baseLimit = baseLimitByGroup.get(groupName) || pairsAdvancingPerGroup;
        return standings
          .slice(baseLimit)
          .filter((standing) => !alreadyQualified.has(standing.pairId));
      })
      .sort(compareWildcardCandidates);

    wildcardCandidates.slice(0, wildcardSlots).forEach((standing) => {
      qualified.push(standing.pairId);
      alreadyQualified.add(standing.pairId);
    });
  }

  return qualified;
}

export function getWildcardPairIds(
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  pairsAdvancingPerGroup: number,
  options: QualificationOptions = {}
): Set<string> {
  const baseQualified = new Set(getQualifiedPairIds(standingsByGroup, groupNames, pairsAdvancingPerGroup));
  const fullQualified = getQualifiedPairIds(standingsByGroup, groupNames, pairsAdvancingPerGroup, options);
  return new Set(fullQualified.filter((pairId) => !baseQualified.has(pairId)));
}

export function markWildcardQualification(
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  pairsAdvancingPerGroup: number,
  options: QualificationOptions = {}
): Map<string, GroupStanding[]> {
  const wildcardPairIds = getWildcardPairIds(standingsByGroup, groupNames, pairsAdvancingPerGroup, options);
  if (wildcardPairIds.size === 0) return standingsByGroup;

  return new Map(
    [...standingsByGroup.entries()].map(([groupName, standings]) => [
      groupName,
      standings.map((standing) => ({
        ...standing,
        qualified: standing.qualified || wildcardPairIds.has(standing.pairId),
      })),
    ])
  );
}
