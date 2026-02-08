import { Player } from './player';

export interface Pair {
  id: string;
  teamName: string;
  player1: Player;
  player2: Player;
  seeding?: number;
  tournamentId: string;
  isActive: boolean;
  createdAt: string;
}
