import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { Match, Tournament } from '../../types';
import { sanitizeMatch, useFirebaseSync, type SyncStoreKey } from '../useFirebaseSync';
import { useTournamentStore } from '../../stores/tournamentStore';
import { usePairStore } from '../../stores/pairStore';
import { useMatchStore } from '../../stores/matchStore';
import { useGroupStore } from '../../stores/groupStore';
import { useCourtStore } from '../../stores/courtStore';
import { useScoreHistoryStore } from '../../stores/scoreHistoryStore';
import { useAnnouncementStore } from '../../stores/announcementStore';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  remoteData: {} as Record<string, unknown>,
  uid: 'user-a' as string | null,
  ref: vi.fn((_db: unknown, path = '') => ({ path })),
  onValue: vi.fn((dbRef: { path: string }, callback: (snapshot: { exists: () => boolean; val: () => unknown }) => void) => {
    const value = dbRef.path === '.info/connected' ? true : mocks.remoteData[dbRef.path] ?? {};
    callback({
      exists: () => value !== null,
      val: () => value,
    });
    return vi.fn();
  }),
  update: vi.fn(() => Promise.resolve()),
}));
const originalConsoleError = console.error.bind(console);

vi.mock('../../lib/firebase', () => ({
  getFirebaseDatabase: vi.fn(() => mocks.db),
  getFirebaseAuth: vi.fn(() => ({ currentUser: mocks.uid ? { uid: mocks.uid } : null })),
  isFirebaseConfigured: vi.fn(() => true),
}));

vi.mock('firebase/database', () => ({
  ref: mocks.ref,
  onValue: mocks.onValue,
  update: mocks.update,
}));

const tournament: Tournament = {
  id: 't1',
  name: 'Spring Open',
  date: '2026-05-02',
  venue: 'Main Hall',
  numberOfCourts: 2,
  status: 'group_stage',
  settings: {
    pointsPerSet: 21,
    numberOfSets: 3,
    deuceRule: 'standard',
    pairsAdvancingPerGroup: 2,
    thirdPlacePlayoff: true,
  },
  createdAt: '2026-05-02T08:00:00.000Z',
  updatedAt: '2026-05-02T08:00:00.000Z',
};

const match = (id: string, status: Match['status'] = 'scheduled'): Match => ({
  id,
  tournamentId: 't1',
  pair1Id: 'p1',
  pair2Id: 'p2',
  status,
  stage: 'group',
  groupId: 'g1',
  score: {
    sets: [],
    setsWonByPair1: 0,
    setsWonByPair2: 0,
    totalPointsPair1: 0,
    totalPointsPair2: 0,
    isComplete: false,
  },
  createdAt: '2026-05-02T08:20:00.000Z',
});

function SyncHarness(props: Parameters<typeof useFirebaseSync>[0]) {
  const status = useFirebaseSync(props);
  return <div>{status}</div>;
}

function resetStores() {
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  usePairStore.setState({ pairs: {} });
  useMatchStore.setState({ matches: {} });
  useGroupStore.setState({ groups: {} });
  useCourtStore.setState({ courts: {} });
  useScoreHistoryStore.setState({ events: {} });
  useAnnouncementStore.setState({ announcements: {} });
}

function seedRemoteData() {
  mocks.remoteData = {
    tournaments: useTournamentStore.getState().tournaments,
    pairs: usePairStore.getState().pairs,
    matches: useMatchStore.getState().matches,
    groups: useGroupStore.getState().groups,
    courts: useCourtStore.getState().courts,
    scoreHistory: useScoreHistoryStore.getState().events,
    announcements: useAnnouncementStore.getState().announcements,
  };
}

async function flushDebounce() {
  await act(async () => {
    vi.advanceTimersByTime(300);
    await Promise.resolve();
    await Promise.resolve();
  });
}

function updatePayloads() {
  return (mocks.update.mock.calls as unknown as Array<[unknown, Record<string, unknown>]>)
    .map(([, updates]) => updates);
}

describe('useFirebaseSync', () => {
  let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.useFakeTimers();
    consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation((message?: unknown, ...args: unknown[]) => {
      const text = typeof message === 'string' ? message : '';
      if (text.includes('not wrapped in act') || text.includes('act(async')) return;
      originalConsoleError(message, ...args);
    });
    vi.clearAllMocks();
    resetStores();
    mocks.remoteData = {};
    mocks.uid = 'user-a';
    mocks.update.mockReset();
    mocks.update.mockImplementation(() => Promise.resolve());
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    consoleErrorSpy.mockRestore();
    resetStores();
  });

  it('patches only changed child records instead of replacing a whole collection', async () => {
    const m1 = match('m1');
    const m2 = match('m2');
    useTournamentStore.setState({ tournaments: { t1: tournament }, activeTournamentId: 't1' });
    useMatchStore.setState({ matches: { m1, m2 } });
    seedRemoteData();

    render(<SyncHarness enabled childWriteKeys={['matches']} writableKeys={['matches']} />);
    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    const changedM1 = { ...m1, status: 'in_progress' as const };
    act(() => {
      useMatchStore.setState({ matches: { m1: changedM1, m2 } });
    });
    await flushDebounce();

    const matchPatch = updatePayloads().find((payload) => Object.hasOwn(payload, 'matches/m1'));
    expect(matchPatch).toEqual({ 'matches/m1': changedM1 });
    expect(matchPatch).not.toHaveProperty('matches/m2');
  });

  it('writes child tombstones for allowed deletions', async () => {
    const m1 = match('m1');
    const m2 = match('m2');
    useMatchStore.setState({ matches: { m1, m2 } });
    seedRemoteData();

    render(
      <SyncHarness
        enabled
        writableKeys={['matches']}
        childWriteKeys={['matches']}
        childDeleteKeys={['matches']}
      />,
    );
    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    act(() => {
      useMatchStore.setState({ matches: { m2 } });
    });
    await flushDebounce();

    const deletePatch = updatePayloads().find((payload) => Object.hasOwn(payload, 'matches/m1'));
    expect(deletePatch).toEqual({ 'matches/m1': null });
    expect(deletePatch).not.toHaveProperty('matches/m2');
  });

  it('does not write child tombstones for roles that cannot delete that store', async () => {
    const m1 = match('m1');
    const m2 = match('m2');
    useMatchStore.setState({ matches: { m1, m2 } });
    seedRemoteData();

    render(<SyncHarness enabled writableKeys={['matches']} childWriteKeys={['matches']} childDeleteKeys={[]} />);
    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    act(() => {
      useMatchStore.setState({ matches: { m2 } });
    });
    await flushDebounce();

    expect(updatePayloads().some((payload) => Object.hasOwn(payload, 'matches/m1'))).toBe(false);
  });

  it('subscribes public spectator mode only to the selected public tournament snapshot', () => {
    mocks.remoteData = {
      'publicTournaments/t1': {
        tournaments: { t1: tournament },
        pairs: {},
        matches: {},
        groups: {},
        courts: {},
        announcements: {},
        updatedAt: '2026-05-02T09:00:00.000Z',
      },
    };
    useScoreHistoryStore.setState({
      events: {
        e1: {
          id: 'e1',
          matchId: 'm1',
          tournamentId: 't1',
          timestamp: '2026-05-02T09:00:00.000Z',
          type: 'score_update',
          previousScore: match('m1').score,
          newScore: match('m1').score,
          previousStatus: 'scheduled',
          newStatus: 'scheduled',
          description: 'Private history',
        },
      },
    });

    act(() => {
      render(<SyncHarness enabled readOnly publicTournamentId="t1" />);
    });

    const subscribedPaths = mocks.onValue.mock.calls.map(([dbRef]) => dbRef.path);
    expect(new Set(subscribedPaths)).toEqual(new Set(['.info/connected', 'publicTournaments/t1']));
    expect(subscribedPaths.every((path) => path === '.info/connected' || path === 'publicTournaments/t1')).toBe(true);
    expect(useTournamentStore.getState().tournaments.t1).toBeDefined();
    expect(useScoreHistoryStore.getState().events).toEqual({});
  });

  it('ignores store mutations outside the writable role scope', async () => {
    const scorekeeperKeys: SyncStoreKey[] = ['tournaments', 'matches', 'courts', 'scoreHistory'];
    usePairStore.setState({
      pairs: {
        p1: {
          id: 'p1',
          teamName: 'Team One',
          player1: { id: 'u1', name: 'Alice' },
          player2: { id: 'u2', name: 'Bob' },
          tournamentId: 't1',
          isActive: true,
          checkedIn: false,
          createdAt: '2026-05-02T08:10:00.000Z',
        },
      },
    });
    seedRemoteData();

    render(<SyncHarness enabled writableKeys={scorekeeperKeys} childWriteKeys={scorekeeperKeys} childDeleteKeys={[]} />);
    await act(async () => {
      vi.advanceTimersByTime(50);
    });

    act(() => {
      usePairStore.setState({
        pairs: {
          p1: {
            ...usePairStore.getState().pairs.p1,
            checkedIn: true,
          },
        },
      });
    });
    await flushDebounce();

    expect(updatePayloads().some((payload) => Object.keys(payload).some((path) => path.startsWith('pairs/')))).toBe(false);
  });

  describe('offline/retry reliability', () => {
    const KEY_A = 'badminton-pending-sync-writes:user-a';
    const readQueue = (key = KEY_A) => {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as { writes: Record<string, unknown> }).writes : null;
    };

    it('persists a batch before update() and removes it only on server ack', async () => {
      let ack: () => void = () => {};
      let persistedAtSend: Record<string, unknown> | null = null;
      mocks.update.mockImplementationOnce(() => {
        persistedAtSend = readQueue();
        return new Promise<void>((resolve) => { ack = resolve; });
      });
      render(<SyncHarness />);
      act(() => { useMatchStore.setState({ matches: { m1: match('m1') } }); });
      await flushDebounce();

      expect(persistedAtSend).toHaveProperty(['matches/m1']);
      expect(readQueue()).toHaveProperty(['matches/m1']); // still unacked (offline)

      await act(async () => { ack(); await Promise.resolve(); await Promise.resolve(); });
      expect(localStorage.getItem(KEY_A)).toBeNull();
    });

    it('replays an unacked offline batch after a simulated reload', async () => {
      mocks.update.mockImplementationOnce(() => new Promise<void>(() => {})); // never acks
      const first = render(<SyncHarness />);
      act(() => { useMatchStore.setState({ matches: { m1: match('m1') } }); });
      await flushDebounce();
      first.unmount();
      resetStores();
      mocks.update.mockClear();

      render(<SyncHarness />);
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      expect(updatePayloads()).toContainEqual(expect.objectContaining({ 'matches/m1': expect.anything() }));
    });

    it('does not replay a path when the remote record is newer than the saved queue', async () => {
      localStorage.setItem(KEY_A, JSON.stringify({
        savedAt: Date.parse('2026-05-02T09:00:00.000Z'),
        writes: { 'matches/m1': match('m1') },
      }));
      mocks.remoteData = { 'matches/m1': { ...match('m1'), updatedAt: '2026-05-02T10:00:00.000Z' } };
      render(<SyncHarness />);
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      expect(updatePayloads().some((u) => 'matches/m1' in u)).toBe(false);
      expect(localStorage.getItem(KEY_A)).toBeNull();
    });

    it('scopes the queue by uid and never replays another user\'s queue', async () => {
      localStorage.setItem(KEY_A, JSON.stringify({ savedAt: 0, writes: { 'matches/m1': match('m1') } }));
      mocks.uid = 'user-b';
      render(<SyncHarness />);
      await act(async () => { await Promise.resolve(); await Promise.resolve(); });
      expect(updatePayloads().some((u) => 'matches/m1' in u)).toBe(false);
      expect(readQueue()).toHaveProperty(['matches/m1']); // user A's queue untouched
    });

    it('retries per path so one rejected path does not block the others, and toasts', async () => {
      mocks.update.mockImplementation(((_r: unknown, updates: Record<string, unknown>) => (
        'matches/bad' in updates
          ? Promise.reject(Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' }))
          : Promise.resolve()
      )) as never);
      render(<SyncHarness />);
      act(() => { useMatchStore.setState({ matches: { good: match('good'), bad: match('bad') } }); });
      await flushDebounce();
      await act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

      const payloads = updatePayloads();
      expect(payloads).toContainEqual({ 'matches/good': expect.anything() });
      expect(payloads).toContainEqual({ 'matches/bad': expect.anything() });
      expect(localStorage.getItem(KEY_A)).toBeNull(); // bad path dropped, not re-queued

      mocks.update.mockClear();
      act(() => { useMatchStore.setState({ matches: { ...useMatchStore.getState().matches, g2: match('g2') } }); });
      await flushDebounce();
      expect(updatePayloads()).toContainEqual({ 'matches/g2': expect.anything() });
    });
  });
});

describe('sanitizeMatch with a best-of-3 result that only stores two sets', () => {
  it('keeps a 2-entry sets array (and a Firebase object form of it) intact, without inventing a third set', () => {
    const base = { id: 'm', score: { setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 25, winnerId: 'p1', isComplete: true } };
    const asArray = sanitizeMatch({
      ...base,
      score: { ...base.score, sets: [
        { pair1Points: 21, pair2Points: 10, isComplete: true, winnerId: 'p1', isKillGame: false },
        { pair1Points: 21, pair2Points: 15, isComplete: true, winnerId: 'p1', isKillGame: false },
      ] },
    }) as { score: { sets: unknown[]; winnerId: string; isComplete: boolean } };
    expect(asArray.score.sets).toHaveLength(2);
    expect(asArray.score.winnerId).toBe('p1');
    expect(asArray.score.isComplete).toBe(true);

    const asObject = sanitizeMatch({
      ...base,
      score: { ...base.score, sets: { 0: { pair1Points: 21, pair2Points: 10, isComplete: true }, 1: { pair1Points: 21, pair2Points: 15, isComplete: true } } },
    }) as { score: { sets: Array<{ pair1Points: number }> } };
    expect(asObject.score.sets.map((set) => set.pair1Points)).toEqual([21, 21]);
  });
});
