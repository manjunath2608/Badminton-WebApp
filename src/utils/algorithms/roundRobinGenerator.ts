import { v4 as uuidv4 } from 'uuid';
import { Match } from '../../types';

/**
 * Split every pairing into rounds where nobody plays twice.
 * Up to 4 teams the simple greedy fill is already optimal (3 rounds). Larger groups use the circle
 * method: n-1 rounds for an even group, n for an odd one (the greedy fill needed 7 rounds for 5 or 6
 * teams, leaving the court idle between rounds that only had one match).
 */
function buildRounds(pairIds: string[]): [string, string][][] {
  if (pairIds.length <= 4) {
    const allMatchups: [string, string][] = [];
    for (let i = 0; i < pairIds.length; i++) {
      for (let j = i + 1; j < pairIds.length; j++) {
        allMatchups.push([pairIds[i], pairIds[j]]);
      }
    }
    const scheduled = new Set<number>();
    const rounds: [string, string][][] = [];
    while (scheduled.size < allMatchups.length) {
      const playingThisRound = new Set<string>();
      const round: [string, string][] = [];
      for (let i = 0; i < allMatchups.length; i++) {
        if (scheduled.has(i)) continue;
        const [a, b] = allMatchups[i];
        if (!playingThisRound.has(a) && !playingThisRound.has(b)) {
          playingThisRound.add(a);
          playingThisRound.add(b);
          scheduled.add(i);
          round.push([a, b]);
        }
      }
      rounds.push(round);
    }
    return rounds;
  }

  const slots: (string | null)[] = [...pairIds];
  if (slots.length % 2 === 1) slots.push(null);
  const size = slots.length;
  const rounds: [string, string][][] = [];
  for (let r = 0; r < size - 1; r++) {
    const round: [string, string][] = [];
    for (let i = 0; i < size / 2; i++) {
      const a = slots[i];
      const b = slots[size - 1 - i];
      if (a && b) round.push([a, b]);
    }
    rounds.push(round);
    slots.splice(1, 0, slots.pop() as string | null);
  }
  return rounds;
}

export function generateRoundRobinMatches(
  tournamentId: string,
  groupId: string,
  pairIds: string[]
): Match[] {
  const matches: Match[] = [];
  // Strictly increasing creation times keep the play order inside a round stable
  // (the schedule sorts by round, then creation time, so equal timestamps made it arbitrary).
  const baseTime = Date.now();

  buildRounds(pairIds).forEach((round, roundIndex) => {
    round.forEach(([a, b]) => {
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
        round: roundIndex + 1,
        createdAt: new Date(baseTime + matches.length).toISOString(),
      });
    });
  });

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
