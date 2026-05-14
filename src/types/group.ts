export interface Group {
  id: string;
  tournamentId: string;
  name: string;
  pairIds: string[];
  courtId?: string;
  matchIds: string[];
  createdAt: string;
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
}
