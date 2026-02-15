import { MatchScore } from './scoring';

export type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'forfeit';
export type MatchStage = 'group' | 'round_of_16' | 'quarterfinal' | 'semifinal' | 'final' | 'third_place' | 'knockout_round_robin';

export interface Match {
  id: string;
  tournamentId: string;
  pair1Id: string;
  pair2Id: string;
  score: MatchScore;
  status: MatchStatus;
  stage: MatchStage;
  groupId?: string;
  courtId?: string;
  round?: number;
  scheduledTime?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}
