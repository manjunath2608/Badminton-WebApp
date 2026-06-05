import type { GroupStanding } from '../types';

export interface QualificationOptions {
  wildcardAdvancers?: number;
  qualifiedTeamsCount?: number;
}

export function compareWildcardCandidates(a: GroupStanding, b: GroupStanding): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (b.wins !== a.wins) return b.wins - a.wins;
  if ((b.draws || 0) !== (a.draws || 0)) return (b.draws || 0) - (a.draws || 0);
  if (b.setDifference !== a.setDifference) return b.setDifference - a.setDifference;
  if (b.pointDifference !== a.pointDifference) return b.pointDifference - a.pointDifference;
  if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
  if (a.pointsAgainst !== b.pointsAgainst) return a.pointsAgainst - b.pointsAgainst;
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
