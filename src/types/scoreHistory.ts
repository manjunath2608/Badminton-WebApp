import { MatchScore } from './scoring';
import { MatchStatus } from './match';

export type ScoreChangeType = 'score_update' | 'match_complete' | 'match_start' | 'match_forfeit' | 'score_undo';

export interface ScoreChangeEvent {
  id: string;
  matchId: string;
  tournamentId: string;
  timestamp: string;
  type: ScoreChangeType;
  previousScore: MatchScore;
  newScore: MatchScore;
  previousStatus: MatchStatus;
  newStatus: MatchStatus;
  description: string;
}
