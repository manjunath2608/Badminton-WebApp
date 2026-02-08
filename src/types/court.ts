export type CourtStatus = 'available' | 'in_use' | 'maintenance';

export interface Court {
  id: string;
  tournamentId: string;
  name: string;
  status: CourtStatus;
  currentMatchId?: string;
  matchesPlayed: number;
}
