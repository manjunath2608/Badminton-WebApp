export interface Group {
  id: string;
  tournamentId: string;
  name: string;
  pairIds: string[];
  courtId?: string;
  matchIds: string[];
  createdAt: string;
}

/**
 * What walkovers (forfeit matches) contributed to a standing's totals. A forfeit is stored as a
 * fabricated score (e.g. 30-0), so cross-group seeding / wildcard ranking subtracts it again: a
 * walkover counts as a plain win (wins/played) but never as set or point margin.
 */
export interface StandingWalkoverShare {
  /** Forfeit matches this team was part of (won or lost). */
  matches: number;
  setDifference: number;
  pointDifference: number;
  pointsFor: number;
}

export interface GroupStanding {
  pairId: string;
  teamName: string;
  played: number;
  wins: number;
  draws?: number;
  losses: number;
  setsWon: number;
  setsLost: number;
  setDifference: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDifference: number;
  rank: number;
  qualified: boolean;
  /** Additive, set by calculateGroupStandings only when the team had a forfeit match. */
  walkover?: StandingWalkoverShare;
}
