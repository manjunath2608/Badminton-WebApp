import type { Tournament } from '../types';
import type { RegistrationRequest } from '../types/registrationRequest';
import type { UserRole } from '../types/auth';
import { PAYMENT_LABELS, requestPaymentState, requestPaymentStatus } from './payment';
import { soloCategoryId } from './registrationContacts';

/**
 * Pure logic behind the organizer's registration notifications (bell entries).
 *
 * Nothing here touches React, Firebase or localStorage-backed stores, so the watermark, dedupe,
 * persistence and role rules can be unit tested directly.
 */

export type RegistrationNotificationKind = 'team' | 'solo' | 'interest' | 'problem';

export interface RegistrationNotification {
  /** Stable dedupe key: `req:{requestId}` for arrivals, `problem:{requestId}` for review notices. */
  key: string;
  kind: RegistrationNotificationKind;
  requestId: string;
  /** Category tournament the request is stored under (or, for a moved solo player, belongs to). */
  categoryId: string;
  /** Event (parent) tournament id used to open the registration page. */
  rootId: string;
  message: string;
  /** When the registration arrived (request.createdAt), or when the problem was noticed. */
  createdAt: string;
  read: boolean;
}

export interface RegistrationNotificationState {
  items: RegistrationNotification[];
  /** Newest request createdAt already turned into a notification, per category tournament id. */
  watermarks: Record<string, string>;
  browserEnabled: boolean;
}

export const MAX_REGISTRATION_NOTIFICATIONS = 50;
export const REGISTRATION_NOTIFICATIONS_KEY_PREFIX = 'badminton-reg-notifications:';

export function emptyRegistrationNotificationState(): RegistrationNotificationState {
  return { items: [], watermarks: {}, browserEnabled: false };
}

/** Only people who can act on registrations get these notifications. */
export function canReceiveRegistrationNotifications(role: UserRole | undefined | null): boolean {
  return role === 'owner' || role === 'admin' || role === 'editor';
}

function categoryLabelFor(tournament: Tournament | undefined): string {
  return tournament?.categoryLabel || tournament?.name || 'Category';
}

function rootIdOf(categoryId: string, tournaments: Record<string, Tournament>): string {
  return tournaments[categoryId]?.parentTournamentId || categoryId;
}

function paymentLabel(request: RegistrationRequest): string {
  return PAYMENT_LABELS[requestPaymentState(requestPaymentStatus(request))];
}

/** Notification for one arrived request; null for kinds organizers are not notified about (check-ins). */
export function notificationForRequest(
  request: RegistrationRequest,
  tournaments: Record<string, Tournament>
): RegistrationNotification | null {
  if (request.type === 'check_in') return null;
  const categoryId = request.type === 'solo_registration' ? soloCategoryId(request) : request.tournamentId;
  const label = categoryLabelFor(tournaments[categoryId]);
  const base = {
    key: `req:${request.id}`,
    requestId: request.id,
    categoryId,
    rootId: rootIdOf(categoryId, tournaments),
    createdAt: request.createdAt,
    read: false,
  };
  if (request.type === 'team_registration') {
    return {
      ...base,
      kind: 'team',
      message: `New team: ${request.player1.name} / ${request.player2.name} (${label}) — ${paymentLabel(request)}`,
    };
  }
  if (request.type === 'solo_registration') {
    return {
      ...base,
      kind: 'solo',
      message: `New solo player: ${request.player1.name} (${label}) — looking for a partner`,
    };
  }
  return {
    ...base,
    kind: 'interest',
    message: `Team-up request: ${request.requester.name} wants to team up with a listed player (${label}) \u2014 waiting for you`,
  };
}

/** Notification for a registration the app could not add automatically. */
export function problemNotification(args: {
  requestId: string;
  categoryId: string;
  message: string;
  tournaments: Record<string, Tournament>;
  now: string;
}): RegistrationNotification {
  return {
    key: `problem:${args.requestId}`,
    kind: 'problem',
    requestId: args.requestId,
    categoryId: args.categoryId,
    rootId: rootIdOf(args.categoryId, args.tournaments),
    message: args.message,
    createdAt: args.now,
    read: false,
  };
}

export interface ScanResult {
  /** Notifications that were not in the state yet (already sorted oldest first). */
  fresh: RegistrationNotification[];
  watermarks: Record<string, string>;
}

/**
 * Turn the requests of the LOADED categories into notifications.
 *
 * - A category with a watermark: every request created after it (any status; another organizer
 *   may already have accepted it while this client was closed).
 * - A category without a watermark (first time this user sees it): only requests still pending,
 *   so an old event does not flood the bell with long-resolved requests.
 * The watermark only advances for categories whose requests were actually loaded, so a request
 * can never slip past it just because a subscription had not delivered yet.
 */
export function scanRequests(
  requests: Record<string, RegistrationRequest>,
  loadedCategoryIds: ReadonlySet<string>,
  tournaments: Record<string, Tournament>,
  state: RegistrationNotificationState
): ScanResult {
  const known = new Set(state.items.map((item) => item.key));
  const watermarks = { ...state.watermarks };
  const fresh: RegistrationNotification[] = [];

  const byCategory = new Map<string, RegistrationRequest[]>();
  Object.values(requests).forEach((request) => {
    if (request.type === 'check_in' || !loadedCategoryIds.has(request.tournamentId)) return;
    byCategory.set(request.tournamentId, [...(byCategory.get(request.tournamentId) || []), request]);
  });

  byCategory.forEach((list, categoryId) => {
    const mark = state.watermarks[categoryId];
    let newest = mark || '';
    list.forEach((request) => {
      if (!request.createdAt) return;
      if (request.createdAt > newest) newest = request.createdAt;
      const eligible = mark ? request.createdAt > mark : request.status === 'pending';
      if (!eligible) return;
      const notification = notificationForRequest(request, tournaments);
      if (!notification || known.has(notification.key)) return;
      known.add(notification.key);
      fresh.push(notification);
    });
    if (newest) watermarks[categoryId] = newest;
  });

  fresh.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.key.localeCompare(b.key));
  return { fresh, watermarks };
}

/** Add notifications (deduped by key, newest first) and keep the list bounded. */
export function mergeNotifications(
  existing: RegistrationNotification[],
  incoming: RegistrationNotification[],
  max = MAX_REGISTRATION_NOTIFICATIONS
): RegistrationNotification[] {
  const seen = new Set(existing.map((item) => item.key));
  const added = incoming.filter((item) => {
    if (seen.has(item.key)) return false;
    seen.add(item.key);
    return true;
  });
  return [...added, ...existing]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.key.localeCompare(a.key))
    .slice(0, Math.max(0, max));
}

export function unreadCount(items: RegistrationNotification[]): number {
  return items.reduce((sum, item) => sum + (item.read ? 0 : 1), 0);
}

export function markAllItemsRead(items: RegistrationNotification[]): RegistrationNotification[] {
  return items.map((item) => (item.read ? item : { ...item, read: true }));
}

// ── Persistence (localStorage, one entry per user) ──────────────────────

export function storageKeyFor(uid: string): string {
  return `${REGISTRATION_NOTIFICATIONS_KEY_PREFIX}${uid}`;
}

function isNotification(value: unknown): value is RegistrationNotification {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return typeof item.key === 'string' && typeof item.message === 'string'
    && typeof item.createdAt === 'string' && typeof item.read === 'boolean'
    && typeof item.categoryId === 'string' && typeof item.rootId === 'string'
    && typeof item.requestId === 'string'
    && (item.kind === 'team' || item.kind === 'solo' || item.kind === 'interest' || item.kind === 'problem');
}

export function loadRegistrationNotificationState(uid: string, storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): RegistrationNotificationState {
  if (!uid || !storage) return emptyRegistrationNotificationState();
  try {
    const raw = storage.getItem(storageKeyFor(uid));
    if (!raw) return emptyRegistrationNotificationState();
    const parsed = JSON.parse(raw) as Partial<RegistrationNotificationState>;
    const watermarks: Record<string, string> = {};
    if (parsed.watermarks && typeof parsed.watermarks === 'object') {
      Object.entries(parsed.watermarks).forEach(([id, value]) => {
        if (typeof value === 'string') watermarks[id] = value;
      });
    }
    return {
      items: mergeNotifications([], Array.isArray(parsed.items) ? parsed.items.filter(isNotification) : []),
      watermarks,
      browserEnabled: parsed.browserEnabled === true,
    };
  } catch {
    return emptyRegistrationNotificationState();
  }
}

export function saveRegistrationNotificationState(
  uid: string,
  state: RegistrationNotificationState,
  storage: Pick<Storage, 'setItem'> | undefined = safeStorage()
): void {
  if (!uid || !storage) return;
  try {
    storage.setItem(storageKeyFor(uid), JSON.stringify({
      items: state.items.slice(0, MAX_REGISTRATION_NOTIFICATIONS),
      watermarks: state.watermarks,
      browserEnabled: state.browserEnabled,
    }));
  } catch {
    // Storage full or blocked: notifications still work for this session.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** Where a notification leads: the registration page of its event, on the right category and view. */
export function notificationTarget(item: RegistrationNotification): string {
  const view = item.kind === 'solo' || item.kind === 'interest' ? 'partners' : 'requests';
  return `/tournament/${item.rootId}/registration?cat=${encodeURIComponent(item.categoryId)}&view=${view}`;
}

/** One grouped line for several notifications arriving at once (offline backlog). */
export function summarizeBacklog(items: RegistrationNotification[]): string {
  const count = (kind: RegistrationNotificationKind) => items.filter((item) => item.kind === kind).length;
  const parts = [
    [count('team'), 'new team', 'new teams'],
    [count('solo'), 'solo player', 'solo players'],
    [count('interest'), 'team-up request', 'team-up requests'],
    [count('problem'), 'registration needing review', 'registrations needing review'],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
    .join(', ');
}
