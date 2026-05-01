import { beforeEach, describe, expect, it } from 'vitest';
import type { Pair } from '../../types';
import { usePairStore } from '../pairStore';

function addPair(teamName: string, tournamentId = 't1') {
  return usePairStore.getState().addPair({
    teamName,
    player1: { name: `${teamName} A` },
    player2: { name: `${teamName} B` },
    tournamentId,
  });
}

function storedPair(overrides: Partial<Pair>): Pair {
  return {
    id: overrides.id || 'pair-id',
    teamName: overrides.teamName || 'Team',
    player1: { id: 'p1', name: 'Player One' },
    player2: { id: 'p2', name: 'Player Two' },
    tournamentId: overrides.tournamentId || 't1',
    isActive: overrides.isActive ?? true,
    checkedIn: overrides.checkedIn ?? false,
    createdAt: overrides.createdAt || '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('pairStore check-in tracking', () => {
  beforeEach(() => {
    usePairStore.setState({ pairs: {} });
  });

  it('creates new pairs as not checked in', () => {
    const id = addPair('Team One');

    expect(usePairStore.getState().pairs[id].checkedIn).toBe(false);
    expect(usePairStore.getState().pairs[id].checkedInAt).toBeUndefined();
  });

  it('checks a pair in and out', () => {
    const id = addPair('Team One');

    usePairStore.getState().setPairCheckIn(id, true);
    expect(usePairStore.getState().pairs[id].checkedIn).toBe(true);
    expect(usePairStore.getState().pairs[id].checkedInAt).toBeDefined();

    usePairStore.getState().setPairCheckIn(id, false);
    expect(usePairStore.getState().pairs[id].checkedIn).toBe(false);
    expect(usePairStore.getState().pairs[id].checkedInAt).toBeUndefined();
  });

  it('bulk check-in only affects the selected tournament', () => {
    const first = addPair('Team One', 't1');
    const second = addPair('Team Two', 't2');

    usePairStore.getState().bulkSetCheckIn('t1', true);

    expect(usePairStore.getState().pairs[first].checkedIn).toBe(true);
    expect(usePairStore.getState().pairs[second].checkedIn).toBe(false);
  });

  it('does not rewrite state for no-op single check-in updates', () => {
    const id = addPair('Team One');
    const initialPairs = usePairStore.getState().pairs;

    usePairStore.getState().setPairCheckIn(id, false);

    expect(usePairStore.getState().pairs).toBe(initialPairs);

    usePairStore.getState().setPairCheckIn(id, true);
    const checkedInPairs = usePairStore.getState().pairs;
    const checkedInAt = checkedInPairs[id].checkedInAt;

    usePairStore.getState().setPairCheckIn(id, true);

    expect(usePairStore.getState().pairs).toBe(checkedInPairs);
    expect(usePairStore.getState().pairs[id].checkedInAt).toBe(checkedInAt);
  });

  it('does not rewrite state for no-op bulk check-in updates', () => {
    const first = addPair('Team One', 't1');
    const second = addPair('Team Two', 't2');
    const initialPairs = usePairStore.getState().pairs;

    usePairStore.getState().bulkSetCheckIn('t1', false);

    expect(usePairStore.getState().pairs).toBe(initialPairs);

    const secondPair = usePairStore.getState().pairs[second];
    usePairStore.getState().bulkSetCheckIn('t1', true);

    expect(usePairStore.getState().pairs[first].checkedIn).toBe(true);
    expect(usePairStore.getState().pairs[second]).toBe(secondPair);
  });

  it('does not rewrite state for no-op bulk seeding updates', () => {
    usePairStore.setState({
      pairs: {
        one: storedPair({ id: 'one', seeding: 1 }),
        two: storedPair({ id: 'two', seeding: 2 }),
      },
    });
    const initialPairs = usePairStore.getState().pairs;

    usePairStore.getState().bulkSetSeeding({ one: 1, two: 2 });

    expect(usePairStore.getState().pairs).toBe(initialPairs);
  });

  it('returns tournament pairs in deterministic registration order', () => {
    usePairStore.setState({
      pairs: {
        late: storedPair({ id: 'late', teamName: 'Late', createdAt: '2026-01-03T00:00:00.000Z' }),
        seedTwo: storedPair({ id: 'seedTwo', teamName: 'Seed Two', seeding: 2, createdAt: '2026-01-01T00:00:00.000Z' }),
        inactiveSeedOne: storedPair({ id: 'inactiveSeedOne', teamName: 'Inactive', seeding: 1, isActive: false }),
        seedOne: storedPair({ id: 'seedOne', teamName: 'Seed One', seeding: 1, createdAt: '2026-01-02T00:00:00.000Z' }),
        otherTournament: storedPair({ id: 'otherTournament', tournamentId: 't2', seeding: 1 }),
        early: storedPair({ id: 'early', teamName: 'Early', createdAt: '2026-01-01T00:00:00.000Z' }),
      },
    });

    expect(usePairStore.getState().getPairsByTournament('t1').map((pair) => pair.id)).toEqual([
      'seedOne',
      'seedTwo',
      'early',
      'late',
    ]);
  });
});
