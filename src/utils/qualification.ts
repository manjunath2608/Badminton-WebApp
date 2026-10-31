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
 * Cross-group performance of a team, with walkovers taken out.
 *
 * A forfeit/walkover is stored as a fabricated score (30-0, or N sets of 21-0), so it must not
 * count as set or point margin when teams of different groups are ranked (bye order, wildcards).
 * Rule: a walkover is a plain win (it counts in wins and played, so in the win ratio) and nothing
 * else. Set difference, point difference and points scored are averaged over the real matches only
 * (played minus walkovers); a team with no real match has a neutral 0 margin.
 */
export function getSeedingMetrics(s: GroupStanding) {
  const walkover = s.walkover;
  const realPlayed = Math.max(0, s.played - (walkover?.matches ?? 0));
  return {
    winRatio: perMatch(s.wins, s.played),
    setDiff: perMatch(s.setDifference - (walkover?.setDifference ?? 0), realPlayed),
    pointDiff: perMatch(s.pointDifference - (walkover?.pointDifference ?? 0), realPlayed),
    pointsFor: perMatch(s.pointsFor - (walkover?.pointsFor ?? 0), realPlayed),
  };
}

/**
 * Compare wildcard candidates across groups.
 * Groups can have different sizes, so raw totals (wins, set/point difference)
 * are normalized per match played before comparing. Walkovers count as plain wins only
 * (see getSeedingMetrics). Also used to order each finishing-rank tier for byes.
 */
export function compareWildcardCandidates(a: GroupStanding, b: GroupStanding): number {
  if (a.rank !== b.rank) return a.rank - b.rank;

  const ma = getSeedingMetrics(a);
  const mb = getSeedingMetrics(b);
  if (mb.winRatio !== ma.winRatio) return mb.winRatio - ma.winRatio;
  if (mb.setDiff !== ma.setDiff) return mb.setDiff - ma.setDiff;
  if (mb.pointDiff !== ma.pointDiff) return mb.pointDiff - ma.pointDiff;
  if (mb.pointsFor !== ma.pointsFor) return mb.pointsFor - ma.pointsFor;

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
