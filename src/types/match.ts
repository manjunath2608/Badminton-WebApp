import { MatchScore } from './scoring';

export type MatchStatus = 'scheduled' | 'in_progress' | 'completed' | 'cancelled' | 'forfeit';
export type MatchStage = 'group' | 'round_of_64' | 'round_of_32' | 'round_of_16' | 'quarterfinal' | 'semifinal' | 'final' | 'third_place' | 'knockout_round_robin';

/**
 * Which knockout bracket a match belongs to. Absent means 'main' (all legacy data).
 * 'plate' is the consolation bracket for teams that did not qualify for the main knockout.
 */
export type MatchBracket = 'main' | 'plate';

export interface Match {
  id: string;
  tournamentId: string;
  pair1Id: string;
  pair2Id: string;
  score: MatchScore;
  status: MatchStatus;
  stage: MatchStage;
  groupId?: string;
  /** Group results that supplied this fixture while the knockout draw was still taking shape. */
  earlyGroupIds?: string[];
  courtId?: string;
  round?: number;
  /** Absent = main bracket. 'plate' = consolation (Plate) bracket; reuses the same knockout stages. */
  bracket?: MatchBracket;
  /** True for auto-completed first-round bye "matches" — excluded from player stats */
  isBye?: boolean;
  scheduledTime?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}
