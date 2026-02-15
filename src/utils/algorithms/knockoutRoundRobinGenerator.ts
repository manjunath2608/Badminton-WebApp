import { v4 as uuidv4 } from 'uuid';
import { Match } from '../../types';
import { GroupStanding } from '../../types';

/**
 * Generate knockout round-robin matches for the 3-court format.
 * 3 group winners play each other in a round-robin (3 matches total).
 * Each match is a single game to the configured pointsPerSet.
 * Winner determined by highest total points scored across all matches.
 */
export function generateKnockoutRoundRobin(
  tournamentId: string,
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[]
): Match[] {
  // Collect group winners (rank 1 from each group)
  const winners: string[] = [];
  const sortedNames = [...groupNames].sort();

  for (const name of sortedNames) {
    const standings = standingsByGroup.get(name);
    if (standings && standings.length > 0) {
      winners.push(standings[0].pairId);
    }
  }

  if (winners.length < 2) return [];

  // Generate round-robin matches: every pair plays every other pair once
  const matches: Match[] = [];
  for (let i = 0; i < winners.length; i++) {
    for (let j = i + 1; j < winners.length; j++) {
      matches.push({
        id: uuidv4(),
        tournamentId,
        pair1Id: winners[i],
        pair2Id: winners[j],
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
