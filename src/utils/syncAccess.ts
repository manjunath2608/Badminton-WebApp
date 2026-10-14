import type { UserRole } from '../types/auth';
import type { SyncStoreKey } from '../hooks/useFirebaseSync';

/**
 * What the realtime sync may do for a signed-in role. One place, mirrored by database.rules.json:
 * owner/admin write everything; editors run the event (everything except tournament deletes and,
 * in the rules, payment fields); scorekeepers only touch scoring-adjacent records; viewers read.
 *
 * NOTE: only the GLOBAL role is considered. Tournament-scoped roles (tournamentMembers) are not read
 * by the client, because a membership-only user cannot read the private `pairs` root in the rules.
 */
export const ALL_WRITE_KEYS: SyncStoreKey[] = ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'];
export const EDITOR_WRITE_KEYS: SyncStoreKey[] = ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'];
export const EDITOR_DELETE_KEYS: SyncStoreKey[] = ['pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'];
export const SCOREKEEPER_WRITE_KEYS: SyncStoreKey[] = ['tournaments', 'matches', 'courts', 'scoreHistory'];

export interface SyncAccess {
  /** Undefined = every store may be written (owner/admin). */
  writableKeys: SyncStoreKey[] | undefined;
  childWriteKeys: SyncStoreKey[];
  childDeleteKeys: SyncStoreKey[] | undefined;
  /** Rewrite every public snapshot on load (owner/admin only). */
  canReplacePublicSnapshots: boolean;
  /** Signed in but with no role document yet, or a viewer. */
  readOnly: boolean;
}

export function deriveSyncAccess(role: UserRole | null | undefined): SyncAccess {
  const isOwnerOrAdmin = role === 'owner' || role === 'admin';
  return {
    writableKeys: role === 'editor' ? EDITOR_WRITE_KEYS : role === 'scorekeeper' ? SCOREKEEPER_WRITE_KEYS : undefined,
    childWriteKeys: isOwnerOrAdmin ? ALL_WRITE_KEYS : role === 'editor' ? EDITOR_WRITE_KEYS : role === 'scorekeeper' ? SCOREKEEPER_WRITE_KEYS : [],
    childDeleteKeys: isOwnerOrAdmin ? ALL_WRITE_KEYS : role === 'editor' ? EDITOR_DELETE_KEYS : role === 'scorekeeper' ? [] : undefined,
    canReplacePublicSnapshots: isOwnerOrAdmin,
    readOnly: !role || role === 'viewer',
  };
}
