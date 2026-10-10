import { beforeEach, describe, expect, it } from 'vitest';
import type { Tournament } from '../../types';
import type { RegistrationRequest } from '../../types/registrationRequest';
import {
  MAX_REGISTRATION_NOTIFICATIONS,
  canReceiveRegistrationNotifications,
  emptyRegistrationNotificationState,
  loadRegistrationNotificationState,
  markAllItemsRead,
  mergeNotifications,
  notificationForRequest,
  notificationTarget,
  saveRegistrationNotificationState,
  scanRequests,
  storageKeyFor,
  summarizeBacklog,
  unreadCount,
  type RegistrationNotification,
} from '../registrationNotifications';

const tournaments = {
  root: { id: 'root', name: 'Open 2026' },
  cat1: { id: 'cat1', name: 'Men', categoryLabel: "Men's Doubles", parentTournamentId: 'root' },
  cat2: { id: 'cat2', name: 'Mixed', categoryLabel: 'Mixed', parentTournamentId: 'root' },
} as unknown as Record<string, Tournament>;

const stamp = (n: number) => `2026-05-01T10:00:${String(n).padStart(2, '0')}.000Z`;

function team(id: string, createdAt: string, extra: Partial<RegistrationRequest> = {}): RegistrationRequest {
  return {
    id, tournamentId: 'cat1', type: 'team_registration', status: 'pending', teamName: 'A / B',
    player1: { name: 'A' }, player2: { name: 'B' }, requester: { name: 'A', email: 'a@x.se' },
    paymentStatus: 'unpaid', createdAt, updatedAt: createdAt, ...extra,
  } as RegistrationRequest;
}
function solo(id: string, createdAt: string, extra: Partial<RegistrationRequest> = {}): RegistrationRequest {
  return {
    id, tournamentId: 'cat2', type: 'solo_registration', status: 'pending', teamName: 'Anna',
    player1: { name: 'Anna' }, requester: { name: 'Anna', email: 'anna@x.se' }, publicConsent: true,
    paymentStatus: 'unpaid', createdAt, updatedAt: createdAt, ...extra,
  } as RegistrationRequest;
}
const byId = (...list: RegistrationRequest[]) => Object.fromEntries(list.map((r) => [r.id, r]));

describe('registration notification messages', () => {
  it('words team, solo and team-up arrivals for the bell', () => {
    expect(notificationForRequest(team('t1', stamp(1)), tournaments)?.message)
      .toBe("New team: A / B (Men's Doubles) — Unpaid");
    expect(notificationForRequest(solo('s1', stamp(1)), tournaments)?.message)
      .toBe('New solo player: Anna (Mixed) — looking for a partner');
    const interest = notificationForRequest({
      id: 'i1', tournamentId: 'cat2', type: 'partner_interest', status: 'pending', teamName: 'Bo',
      targetSoloId: 's1', requester: { name: 'Bo', phone: '+4670' }, createdAt: stamp(2), updatedAt: stamp(2),
    } as RegistrationRequest, tournaments);
    expect(interest?.kind).toBe('interest');
    expect(interest?.message).toContain('Bo wants to team up');
  });

  it('does not notify about check-ins and opens solo/interest on the partner view of the event', () => {
    expect(notificationForRequest({ ...team('c1', stamp(1)), type: 'check_in' } as unknown as RegistrationRequest, tournaments)).toBeNull();
    const item = notificationForRequest(solo('s1', stamp(1)), tournaments)!;
    expect(item.rootId).toBe('root');
    expect(notificationTarget(item)).toBe('/tournament/root/registration?cat=cat2&view=partners');
    expect(notificationTarget(notificationForRequest(team('t1', stamp(1)), tournaments)!)).toContain('view=requests');
  });

  it('uses the category a moved solo player belongs to', () => {
    expect(notificationForRequest(solo('s1', stamp(1), { categoryId: 'cat1' } as Partial<RegistrationRequest>), tournaments)?.categoryId).toBe('cat1');
  });
});

describe('scanRequests (watermark and dedupe)', () => {
  const loaded = new Set(['cat1', 'cat2']);

  it('first time: notifies pending requests only and sets the watermark to the newest', () => {
    const state = emptyRegistrationNotificationState();
    const { fresh, watermarks } = scanRequests(
      byId(team('t1', stamp(1)), team('old', stamp(0), { status: 'approved' }), solo('s1', stamp(2))),
      loaded, tournaments, state
    );
    expect(fresh.map((n) => n.requestId)).toEqual(['t1', 's1']);
    expect(watermarks).toEqual({ cat1: stamp(1), cat2: stamp(2) });
  });

  it('catches up on requests that arrived while the organizer was offline, whatever their status', () => {
    const state = { ...emptyRegistrationNotificationState(), watermarks: { cat1: stamp(5), cat2: stamp(5) } };
    const { fresh, watermarks } = scanRequests(
      byId(team('before', stamp(4)), team('t-offline', stamp(8), { status: 'approved' }), solo('s-offline', stamp(9))),
      loaded, tournaments, state
    );
    expect(fresh.map((n) => n.requestId)).toEqual(['t-offline', 's-offline']);
    expect(watermarks).toEqual({ cat1: stamp(8), cat2: stamp(9) });
  });

  it('never creates the same notification twice and does not advance the watermark of categories that are not loaded', () => {
    const requests = byId(team('t1', stamp(3)), solo('s1', stamp(4)));
    const first = scanRequests(requests, new Set(['cat1']), tournaments, emptyRegistrationNotificationState());
    expect(first.fresh.map((n) => n.requestId)).toEqual(['t1']);
    expect(first.watermarks).toEqual({ cat1: stamp(3) });

    const state = { ...emptyRegistrationNotificationState(), items: first.fresh, watermarks: first.watermarks };
    const second = scanRequests(requests, loaded, tournaments, state);
    expect(second.fresh.map((n) => n.requestId)).toEqual(['s1']);
    const third = scanRequests(requests, loaded, tournaments, { ...state, items: [...first.fresh, ...second.fresh], watermarks: second.watermarks });
    expect(third.fresh).toEqual([]);
  });
});

describe('mergeNotifications', () => {
  const item = (n: number, key = `req:${n}`): RegistrationNotification => ({
    key, kind: 'team', requestId: String(n), categoryId: 'cat1', rootId: 'root', message: `m${n}`, createdAt: stamp(n % 60), read: false,
  });

  it('dedupes by key, newest first', () => {
    const merged = mergeNotifications([item(1), item(2)], [item(2), item(3)]);
    expect(merged.map((n) => n.key)).toEqual(['req:3', 'req:2', 'req:1']);
  });

  it('keeps the list bounded, dropping the oldest', () => {
    const many = Array.from({ length: MAX_REGISTRATION_NOTIFICATIONS + 20 }, (_, i) => ({
      ...item(i), createdAt: new Date(Date.UTC(2026, 4, 1, 0, i)).toISOString(),
    }));
    const merged = mergeNotifications([], many);
    expect(merged).toHaveLength(MAX_REGISTRATION_NOTIFICATIONS);
    expect(merged[0].key).toBe(`req:${MAX_REGISTRATION_NOTIFICATIONS + 19}`);
  });

  it('counts unread and marks everything read', () => {
    const list = [item(1), { ...item(2), read: true }];
    expect(unreadCount(list)).toBe(1);
    expect(unreadCount(markAllItemsRead(list))).toBe(0);
  });

  it('summarises a backlog by kind', () => {
    const list = [item(1), item(2), { ...item(3), kind: 'solo' as const }, { ...item(4), kind: 'problem' as const }];
    expect(summarizeBacklog(list)).toBe('2 new teams, 1 solo player, 1 registration needing review');
  });
});

describe('persistence per user', () => {
  beforeEach(() => localStorage.clear());

  it('stores and restores state under a key per uid, never mixing users', () => {
    const mine = { items: [notificationForRequest(team('t1', stamp(1)), tournaments)!], watermarks: { cat1: stamp(1) }, browserEnabled: true };
    saveRegistrationNotificationState('uid-a', mine);
    expect(localStorage.getItem(storageKeyFor('uid-a'))).toBeTruthy();
    expect(loadRegistrationNotificationState('uid-a')).toEqual(mine);
    expect(loadRegistrationNotificationState('uid-b')).toEqual(emptyRegistrationNotificationState());
  });

  it('survives corrupt data and drops malformed entries', () => {
    localStorage.setItem(storageKeyFor('uid-a'), '{not json');
    expect(loadRegistrationNotificationState('uid-a')).toEqual(emptyRegistrationNotificationState());
    localStorage.setItem(storageKeyFor('uid-a'), JSON.stringify({ items: [{ key: 1 }, null], watermarks: { cat1: 5, cat2: stamp(2) } }));
    const loaded = loadRegistrationNotificationState('uid-a');
    expect(loaded.items).toEqual([]);
    expect(loaded.watermarks).toEqual({ cat2: stamp(2) });
  });

  it('truncates what it saves to the bound', () => {
    const items = Array.from({ length: MAX_REGISTRATION_NOTIFICATIONS + 10 }, (_, i) => ({
      key: `req:${i}`, kind: 'team' as const, requestId: String(i), categoryId: 'cat1', rootId: 'root', message: 'm',
      createdAt: new Date(Date.UTC(2026, 4, 1, 0, i)).toISOString(), read: false,
    }));
    saveRegistrationNotificationState('uid-a', { items, watermarks: {}, browserEnabled: false });
    expect(JSON.parse(localStorage.getItem(storageKeyFor('uid-a'))!).items).toHaveLength(MAX_REGISTRATION_NOTIFICATIONS);
  });
});

describe('role gating', () => {
  it('only owner, admin and editor receive registration notifications', () => {
    expect(canReceiveRegistrationNotifications('owner')).toBe(true);
    expect(canReceiveRegistrationNotifications('admin')).toBe(true);
    expect(canReceiveRegistrationNotifications('editor')).toBe(true);
    expect(canReceiveRegistrationNotifications('scorekeeper')).toBe(false);
    expect(canReceiveRegistrationNotifications('viewer')).toBe(false);
    expect(canReceiveRegistrationNotifications(undefined)).toBe(false);
    expect(canReceiveRegistrationNotifications(null)).toBe(false);
  });
});
