import { MatchStage } from './match';

export interface BracketSlot {
  id: string;
  stage: MatchStage;
  position: number;
  pair1Id?: string;
  pair2Id?: string;
  matchId?: string;
  winnerId?: string;
  pair1Source?: { stage: MatchStage; position: number; result: 'winner' | 'loser' };
  pair2Source?: { stage: MatchStage; position: number; result: 'winner' | 'loser' };
}

export interface KnockoutBracket {
  id: string;
  tournamentId: string;
  slots: BracketSlot[];
  createdAt: string;
}
