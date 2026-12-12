import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useWeeklySchedule } from './useWeeklySchedule';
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

it('waits for a fresh schedule even when a previous release saved a roster', async () => {
  localStorage.setItem(cacheKey, JSON.stringify({
    source: 'app', sessions: { friday: session }, members: {}, savedAt: Date.now(),
  }));
  const { result } = renderHook(useWeeklySchedule);
  expect(result.current.records).toBeNull();
  expect(localStorage.getItem(cacheKey)).toBeNull();
  await expect(result.current.saveSession('friday', session, 1)).rejects.toThrow('unavailable');
  publish({});
  expect(result.current.records).toEqual({});
});

it('drops the live board when Firebase confirms it was removed or access is denied', () => {
  const { result } = renderHook(useWeeklySchedule);
  publish({ friday: session });
  vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
  act(() => receive({ exists: () => false, child: () => ({ val: () => null }) }));
  expect(result.current.source).toBe('sheet');
  expect(result.current.records).toBeNull();
  publish({ friday: session });
  act(() => deny());
  expect(result.current.dbError).toBeTruthy();
  expect(result.current.records).toBeNull();
});
