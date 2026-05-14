import { Player } from './player';

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced';

export interface Pair {
  id: string;
  teamName: string;
  player1: Player;
  player2: Player;
  seeding?: number;
  skillLevel?: SkillLevel;
  tournamentId: string;
  isActive: boolean;
  checkedIn?: boolean;
  checkedInAt?: string;
  withdrawnAt?: string;
  withdrawalReason?: string;
  createdAt: string;
}
