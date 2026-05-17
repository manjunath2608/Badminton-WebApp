import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { Match, Tournament } from '../../types';
import { useFirebaseSync, type SyncStoreKey } from '../useFirebaseSync';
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
});
