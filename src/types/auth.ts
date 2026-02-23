/**
 * Role-based permission system for Shuttle Smashers Tournament
 *
 * Roles:
 * - admin:   Full access. Can create/delete tournaments, manage users, change settings.
 * - editor:  Can enter and edit scores, manage registrations, and assign groups.
 * - viewer:  Read-only. Can view tournaments, scores, stats, and scoreboard.
 */

export type UserRole = 'admin' | 'editor' | 'viewer';

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  phoneNumber: string | null;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string;
}

export interface AdminRequest {
  uid: string;
  displayName: string | null;
  email: string | null;
  status: 'pending' | 'approved' | 'denied';
  requestedAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
}

/**
 * Defines what each role can do in the app
 */
export const ROLE_PERMISSIONS: Record<UserRole, {
  label: string;
  emoji: string;
  description: string;
  canCreateTournament: boolean;
  canDeleteTournament: boolean;
  canEditSettings: boolean;
  canManageTeams: boolean;
  canEditScores: boolean;
  canManageGroups: boolean;
  canManageKnockout: boolean;
  canManageCourts: boolean;
  canManageUsers: boolean;
  canViewTournament: boolean;
  canShareTournament: boolean;
}> = {
  admin: {
    label: 'Admin',
    emoji: '👑',
    description: 'Full access — create tournaments, manage users, enter scores',
    canCreateTournament: true,
    canDeleteTournament: true,
    canEditSettings: true,
    canManageTeams: true,
    canEditScores: true,
    canManageGroups: true,
    canManageKnockout: true,
    canManageCourts: true,
    canManageUsers: true,
    canViewTournament: true,
    canShareTournament: true,
  },
  editor: {
    label: 'Editor',
    emoji: '✏️',
    description: 'Enter scores, manage teams, assign groups & courts',
    canCreateTournament: false,
    canDeleteTournament: false,
    canEditSettings: false,
    canManageTeams: true,
    canEditScores: true,
    canManageGroups: true,
    canManageKnockout: true,
    canManageCourts: true,
    canManageUsers: false,
    canViewTournament: true,
    canShareTournament: true,
  },
  viewer: {
    label: 'Viewer',
    emoji: '👀',
    description: 'View tournaments, scores, stats — read-only access',
    canCreateTournament: false,
    canDeleteTournament: false,
    canEditSettings: false,
    canManageTeams: false,
    canEditScores: false,
    canManageGroups: false,
    canManageKnockout: false,
    canManageCourts: false,
    canManageUsers: false,
    canViewTournament: true,
    canShareTournament: false,
  },
};
