import { beforeEach, describe, expect, it } from 'vitest';
import { usePairStore } from '../pairStore';

function addPair(teamName: string, tournamentId = 't1') {
  return usePairStore.getState().addPair({
    teamName,
    player1: { name: `${teamName} A` },
    player2: { name: `${teamName} B` },
    tournamentId,
  });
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
});
