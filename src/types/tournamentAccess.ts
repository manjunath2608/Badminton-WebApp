import type { UserRole } from './auth';

export type TournamentAccessRole = UserRole;

export interface TournamentMember {
  uid: string;
  role: TournamentAccessRole;
  tournamentId?: string;
  displayName?: string | null;
  email?: string | null;
  createdAt?: string;
  updatedAt?: string;
  invitedBy?: string;
}

export const TOURNAMENT_ACCESS_ROLES: TournamentAccessRole[] = [
  'owner',
  'admin',
  'editor',
  'scorekeeper',
  'viewer',
];

export function canManageTournamentMembers(role: TournamentAccessRole): boolean {
  return role === 'owner' || role === 'admin';
}

export function canEditTournamentData(role: TournamentAccessRole): boolean {
  return role === 'owner' || role === 'admin' || role === 'editor';
}

export function canScoreTournament(role: TournamentAccessRole): boolean {
  return canEditTournamentData(role) || role === 'scorekeeper';
}
