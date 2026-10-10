import { beforeEach, describe, expect, it } from 'vitest';
import type { Tournament } from '../../types';
import type { RegistrationRequest } from '../../types/registrationRequest';
import { useRegistrationNotificationStore } from '../registrationNotificationStore';
import { problemNotification, storageKeyFor } from '../../utils/registrationNotifications';

const tournaments = {
  root: { id: 'root', name: 'Open' },
  cat1: { id: 'cat1', name: 'Men', categoryLabel: "Men's Doubles", parentTournamentId: 'root' },
} as unknown as Record<string, Tournament>;
const request = (id: string, createdAt: string): RegistrationRequest => ({
  id, tournamentId: 'cat1', type: 'solo_registration', status: 'pending', teamName: 'Anna',
  player1: { name: 'Anna' }, requester: { name: 'Anna', email: 'a@x.se' }, publicConsent: true,
  createdAt, updatedAt: createdAt,
} as RegistrationRequest);
const store = () => useRegistrationNotificationStore.getState();

describe('registrationNotificationStore', () => {
  beforeEach(() => {
    localStorage.clear();
    useRegistrationNotificationStore.setState({ uid: null, items: [], watermarks: {}, browserEnabled: false });
  });

  it('does nothing without a signed-in user', () => {
    expect(store().ingestRequests({ r1: request('r1', '2026-05-01T10:00:00.000Z') }, new Set(['cat1']), tournaments)).toEqual([]);
    expect(localStorage.length).toBe(0);
  });

  it('persists per uid and restores after a reload, with a watermark so only newer arrivals notify', () => {
    store().load('uid-a');
    const first = store().ingestRequests({ r1: request('r1', '2026-05-01T10:00:00.000Z') }, new Set(['cat1']), tournaments);
    expect(first).toHaveLength(1);
    expect(store().items[0].message).toBe('New solo player: Anna (Men\'s Doubles) — looking for a partner');
    store().markAllRead();

    // "Reload": fresh in-memory state, same localStorage.
    useRegistrationNotificationStore.setState({ uid: null, items: [], watermarks: {}, browserEnabled: false });
    store().load('uid-a');
    expect(store().items).toHaveLength(1);
    expect(store().items[0].read).toBe(true);

    // r1 is not re-notified; r2 arrived while the app was closed.
    const requests = { r1: request('r1', '2026-05-01T10:00:00.000Z'), r2: request('r2', '2026-05-01T11:00:00.000Z') };
    const fresh = store().ingestRequests(requests, new Set(['cat1']), tournaments);
    expect(fresh.map((n) => n.requestId)).toEqual(['r2']);
    expect(store().items).toHaveLength(2);

    // Another user starts from scratch.
    store().load('uid-b');
    expect(store().items).toHaveLength(0);
    expect(localStorage.getItem(storageKeyFor('uid-a'))).toBeTruthy();
    expect(localStorage.getItem(storageKeyFor('uid-b'))).toBeNull();
  });

  it('adds "not added automatically" notices once and respects mark-read', () => {
    store().load('uid-a');
    const notice = problemNotification({
      requestId: 'r9', categoryId: 'cat1', message: 'Registration "A / B" needs manual review: duplicate', tournaments, now: '2026-05-01T12:00:00.000Z',
    });
    expect(store().addNotifications([notice])).toHaveLength(1);
    expect(store().addNotifications([notice])).toHaveLength(0);
    expect(store().items).toHaveLength(1);
    store().markRead(notice.key);
    expect(store().items[0].read).toBe(true);
  });
});
