export interface SetScore {
  pair1Points: number;
  pair2Points: number;
  isComplete: boolean;
  winnerId?: string;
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
