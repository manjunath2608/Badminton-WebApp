/**
 * Swiss Ladder data structures.
 * Each round, players with similar records are paired (no rematches).
 * After a configured number of rounds, standings are tiebroken (Buchholz / SB).
 */

export interface SwissMatch {
  id: string;
  round: number;
  pair1Id: string;
  pair2Id?: string;            // undefined → bye
  matchId?: string;             // links to matchStore once created
  winnerPairId?: string;        // populated when complete
  isBye?: boolean;
}

export interface SwissBracket {
  pairCount: number;
  totalRounds: number;          // typically ceil(log2(N)), capped to <= N-1
  currentRound: number;         // 1-indexed, advances when all matches in current round are complete
  rounds: SwissMatch[][];       // rounds[i] = matches in round i+1
  /** Per-pair tally so we don't recompute every round */
  records: Record<string, { wins: number; losses: number; opponents: string[]; pointsFor: number; pointsAgainst: number }>;
  finalStandings?: SwissStanding[];
}

export interface SwissStanding {
  pairId: string;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  buchholz: number;            // sum of opponents' wins (tiebreaker)
  sonneborn: number;           // sum of (defeated opponents' wins) + half (drawn opponents' wins)
}
