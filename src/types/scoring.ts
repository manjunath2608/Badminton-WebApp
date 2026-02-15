export interface SetScore {
  pair1Points: number;
  pair2Points: number;
  isComplete: boolean;
  winnerId?: string;
  isKillGame?: boolean; // Marks this set as the kill game (3rd set tiebreaker) for UI distinction
}

export interface MatchScore {
  sets: SetScore[];
  setsWonByPair1: number;
  setsWonByPair2: number;
  totalPointsPair1: number;
  totalPointsPair2: number;
  winnerId?: string;
  isComplete: boolean;
}
