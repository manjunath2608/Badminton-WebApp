import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useWeeklySchedule } from './useWeeklySchedule';
import { readScheduleCache, storeScheduleCache } from './scheduleCache';
import type { Session } from './schedule';

interface BoardEvent {
  exists(): boolean;
  child(path: string): { val(): unknown };
}
let receive: (event: BoardEvent) => void;
let deny: () => void;
const cacheKey = 'weekly-board:v1:test-db';
vi.mock('../lib/firebase', () => {
  const db = { app: { options: { databaseURL: 'test-db' } } };
  return { getFirebaseDatabase: () => db, getFirebaseAuth: () => null };
});
vi.mock('firebase/database', () => ({
  ref: vi.fn(),
  onValue: (_: unknown, next: typeof receive, error: typeof deny) => {
    receive = next;
    deny = error;
    return () => {};
  },
}));
const session: Session = { startsAt: '2030-03-15T18:00', venue: 'Frescati', duration: '2hrs',
  courts: '6', players: 'Ada', notes: '', cancelled: false, revision: 1 };

function publish(sessions: Record<string, Session>) {
  act(() => receive({ exists: () => true, child: path => ({ val: () => path === 'sessions' ? sessions : {} }) }));
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

it('opens a saved schedule read-only and accepts a live empty board on refresh', async () => {
  const first = renderHook(useWeeklySchedule);
  expect(first.result.current.records).toBeNull();
  publish({ friday: session });
  first.unmount();
  const { result } = renderHook(useWeeklySchedule);
  expect(result.current.records?.friday.venue).toBe('Frescati');
  expect(result.current.cachedAt).toBeTruthy();
  await expect(result.current.saveSession('friday', session, 1)).rejects.toThrow('unavailable');
  expect(result.current.canImport).toBe(false);
  publish({});
  expect(result.current.source).toBe('app');
  expect(result.current.records).toEqual({});
  expect(result.current.cachedAt).toBeUndefined();
  expect(readScheduleCache(cacheKey)?.sessions).toEqual({});
});

it('drops a cached app board when Firebase confirms it was removed or access is denied', () => {
  const first = renderHook(useWeeklySchedule);
  publish({ friday: session });
  first.unmount();
  const { result } = renderHook(useWeeklySchedule);
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  act(() => receive({ exists: () => false, child: () => ({ val: () => null }) }));
  expect(result.current.source).toBe('sheet');
  expect(result.current.records).toBeNull();
  expect(readScheduleCache(cacheKey)).toBeNull();
  publish({ friday: session });
  act(() => deny());
  expect(result.current.dbError).toBeTruthy();
  expect(result.current.source).toBe('loading');
  expect(result.current.records).toBeNull();
  expect(readScheduleCache(cacheKey)).toBeNull();
});

it('ignores expired, malformed or unavailable storage', () => {
  storeScheduleCache(cacheKey, { sessions: {}, members: {}, source: 'app', savedAt: Date.now() - 86400000 });
  expect(readScheduleCache(cacheKey)).toBeNull();
  localStorage.setItem(cacheKey, '{');
  expect(readScheduleCache(cacheKey)).toBeNull();
  localStorage.setItem(cacheKey, JSON.stringify({ sessions: { a: {} }, members: {}, source: 'app', savedAt: Date.now() }));
  expect(readScheduleCache(cacheKey)).toBeNull();
  vi.stubGlobal('localStorage', { getItem() { throw Error(); }, setItem() { throw Error(); } });
  expect(readScheduleCache(cacheKey)).toBeNull();
  const { result } = renderHook(useWeeklySchedule);
  publish({ friday: session });
  expect(result.current.records?.friday).toEqual(session);
});
