import { v4 as uuidv4 } from 'uuid';
import { Match } from '../../types';

export function generateRoundRobinMatches(
  tournamentId: string,
  groupId: string,
  pairIds: string[]
): Match[] {
  const matches: Match[] = [];
  const allMatchups: [string, string][] = [];

  for (let i = 0; i < pairIds.length; i++) {
    for (let j = i + 1; j < pairIds.length; j++) {
      allMatchups.push([pairIds[i], pairIds[j]]);
    }
  }

  const scheduled = new Set<number>();
  let round = 1;

  while (scheduled.size < allMatchups.length) {
    const playingThisRound = new Set<string>();
    for (let i = 0; i < allMatchups.length; i++) {
      if (scheduled.has(i)) continue;
      const [a, b] = allMatchups[i];
      if (!playingThisRound.has(a) && !playingThisRound.has(b)) {
        playingThisRound.add(a);
        playingThisRound.add(b);
        scheduled.add(i);
        matches.push({
          id: uuidv4(),
          tournamentId,
          pair1Id: a,
          pair2Id: b,
          score: {
            sets: [],
            setsWonByPair1: 0,
            setsWonByPair2: 0,
            totalPointsPair1: 0,
            totalPointsPair2: 0,
            isComplete: false,
          },
          status: 'scheduled',
          stage: 'group',
          groupId,
          round,
          createdAt: new Date().toISOString(),
        });
      }
    }
    round++;
  }

  return matches;
}

export function distributeIntoGroups(pairIds: string[], numberOfGroups: number): string[][] {
  const groups: string[][] = Array.from({ length: numberOfGroups }, () => []);

  pairIds.forEach((pairId, index) => {
    const cycle = Math.floor(index / numberOfGroups);
    const pos = index % numberOfGroups;
    const groupIdx = cycle % 2 === 0 ? pos : numberOfGroups - 1 - pos;
    groups[groupIdx].push(pairId);
  });

  return groups;
}

export function getBalancedGroupCount(pairCount: number, requestedGroupCount = 0): number {
  if (pairCount <= 0) return 0;
  if (pairCount < 6) return 1;

  const maxGroupsWithoutSmallGroups = Math.max(1, Math.floor(pairCount / 3));

  if (requestedGroupCount > 0) {
    return Math.min(requestedGroupCount, maxGroupsWithoutSmallGroups);
  }

  return maxGroupsWithoutSmallGroups;
}
