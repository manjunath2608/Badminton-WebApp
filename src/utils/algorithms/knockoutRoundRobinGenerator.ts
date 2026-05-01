import { v4 as uuidv4 } from 'uuid';
import { Match } from '../../types';
import { GroupStanding } from '../../types';

/**
 * Generate knockout round-robin matches for the final playoff stage.
 * All qualified teams from each group play each other once.
 * Each match is a single game to the configured pointsPerSet.
 * Winner determined by highest total points scored across all matches.
 */
export function generateKnockoutRoundRobin(
  tournamentId: string,
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[]
): Match[] {
  const advancers: string[] = [];
  const sortedNames = [...groupNames].sort();

  for (const name of sortedNames) {
    const standings = standingsByGroup.get(name);
    if (standings && standings.length > 0) {
      const qualified = standings.filter((standing) => standing.qualified);
      const groupAdvancers = qualified.length > 0 ? qualified : standings.slice(0, 1);
      groupAdvancers.forEach((standing) => {
        if (!advancers.includes(standing.pairId)) {
          advancers.push(standing.pairId);
        }
      });
    }
  }

  if (advancers.length < 2) return [];

  // Generate round-robin matches: every pair plays every other pair once
  const matches: Match[] = [];
  for (let i = 0; i < advancers.length; i++) {
    for (let j = i + 1; j < advancers.length; j++) {
      matches.push({
        id: uuidv4(),
        tournamentId,
        pair1Id: advancers[i],
        pair2Id: advancers[j],
        score: {
          sets: [],
          setsWonByPair1: 0,
          setsWonByPair2: 0,
          totalPointsPair1: 0,
          totalPointsPair2: 0,
          isComplete: false,
        },
        status: 'scheduled',
        stage: 'knockout_round_robin',
        round: 1,
        createdAt: new Date().toISOString(),
      });
    }
  }

  return matches;
}
