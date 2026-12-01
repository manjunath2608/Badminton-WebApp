/**
 * Role-based permission system for Shuttle Smashers Tournament
 *
 * Roles:
 * - owner:   Full access. Can manage users and all tournament operations.
 * - admin:   Tournament admin. Can create/delete tournaments, manage operations and payments, but not users.
 * - editor:  Existing-tournament operator. Can manage teams, groups, courts, knockout, scores and announcements. No payments.
 * - scorekeeper: Match-day scoring. Can enter scores and trigger automatic score progression only.
 * - viewer:  Read-only. Can view tournaments, scores, stats, and scoreboard.
 */

export type UserRole = 'owner' | 'admin' | 'editor' | 'scorekeeper' | 'viewer';

export const ROLE_ORDER: UserRole[] = ['owner', 'admin', 'editor', 'scorekeeper', 'viewer'];

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  phoneNumber: string | null;
  role: UserRole;
  isOwner?: boolean;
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
  /** Post / edit / delete announcements (owner, admin, editor). */
  canPostAnnouncements: boolean;
  /** See AND change payment information (fees collected, Paid/Unpaid, reminders). Owner and admin only. */
  canManagePayments: boolean;
  /** Alias of canManagePayments: viewing and managing payments are the same privilege. */
  canViewPayments: boolean;
  canViewTournament: boolean;
  canShareTournament: boolean;
}> = {
  owner: {
    label: 'Owner',
    emoji: '🔐',
    description: 'Full access — manage users, roles, and tournaments',
    canCreateTournament: true,
    canDeleteTournament: true,
    canEditSettings: true,
    canManageTeams: true,
    canEditScores: true,
    canManageGroups: true,
    canManageKnockout: true,
    canManageCourts: true,
    canManageUsers: true,
    canPostAnnouncements: true,
    canManagePayments: true,
    canViewPayments: true,
    canViewTournament: true,
    canShareTournament: true,
  },
  admin: {
    label: 'Admin',
    emoji: '👑',
    description: 'Club admin — manages tournaments and weekly badminton',
    canCreateTournament: true,
    canDeleteTournament: true,
    canEditSettings: true,
    canManageTeams: true,
    canEditScores: true,
    canManageGroups: true,
    canManageKnockout: true,
    canManageCourts: true,
    canManageUsers: false,
    canPostAnnouncements: true,
    canManagePayments: true,
    canViewPayments: true,
    canViewTournament: true,
    canShareTournament: true,
  },
  editor: {
    label: 'Editor',
    emoji: '✏️',
    description: 'Existing tournaments — teams, groups, courts, knockout, scores and announcements (no payments)',
    canCreateTournament: false,
    canDeleteTournament: false,
    canEditSettings: false,
    canManageTeams: true,
    canEditScores: true,
    canManageGroups: true,
    canManageKnockout: true,
    canManageCourts: true,
    canManageUsers: false,
    canPostAnnouncements: true,
    canManagePayments: false,
    canViewPayments: false,
    canViewTournament: true,
    canShareTournament: true,
  },
  scorekeeper: {
    label: 'Scorekeeper',
    emoji: '🎯',
    description: 'Match-day scoring — enter and correct scores only',
    canCreateTournament: false,
    canDeleteTournament: false,
    canEditSettings: false,
    canManageTeams: false,
    canEditScores: true,
    canManageGroups: false,
    canManageKnockout: false,
    canManageCourts: false,
    canManageUsers: false,
    canPostAnnouncements: false,
    canManagePayments: false,
    canViewPayments: false,
    canViewTournament: true,
    canShareTournament: false,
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
    canPostAnnouncements: false,
    canManagePayments: false,
    canViewPayments: false,
    canViewTournament: true,
    canShareTournament: false,
  },
};

export function canManageWeeklyGames(role: UserRole | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

export function normalizeUserRole(role: unknown, isOwner?: unknown): UserRole {
  if (isOwner === true || role === 'owner') return 'owner';
  return typeof role === 'string' && role in ROLE_PERMISSIONS ? (role as UserRole) : 'viewer';
}

export function roleStoragePatch(role: UserRole): { role: Exclude<UserRole, 'owner'>; isOwner: boolean } {
  return role === 'owner'
    ? { role: 'admin', isOwner: true }
    : { role, isOwner: false };
}

/**
 * Single source of truth for payment visibility AND marking paid: owner and admin only (the app
 * normalises Firebase role admin + isOwner to owner). Use this for non-hook code (CSV, notifications);
 * components use `usePermissions().canManagePayments`, which is derived from the same table.
 */
export function canManagePaymentsFor(role: UserRole | null | undefined): boolean {
  return !!role && ROLE_PERMISSIONS[role]?.canManagePayments === true;
}
