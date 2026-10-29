import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { useMatchStore } from '../../stores/matchStore';
import { ConflictBanner } from '../../components/ConflictBanner';
import { useConflictDetection } from '../useConflictDetection';
import type { Match, MatchScore } from '../../types';

const empty: MatchScore = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
const remote: MatchScore = {
  sets: [{ pair1Points: 21, pair2Points: 15, isComplete: true, winnerId: 'p1' }],
  setsWonByPair1: 1, setsWonByPair2: 0, totalPointsPair1: 21, totalPointsPair2: 15, isComplete: true, winnerId: 'p1',
};

function seed() {
  const match: Match = {
    id: 'm1', tournamentId: 't1', pair1Id: 'p1', pair2Id: 'p2', score: empty, status: 'in_progress', stage: 'group', createdAt: 'x',
  };
  useMatchStore.setState({ matches: { m1: match } });
}

describe('useConflictDetection', () => {
  afterEach(() => { cleanup(); useMatchStore.setState({ matches: {} }); });

  it('flags a remote change during editing and resolving never writes the stale local snapshot back', () => {
    seed();
    const { result } = renderHook(() => useConflictDetection('t1'));
    act(() => result.current.markEditing('m1'));
    act(() => {
      // Another device completed the match (arrives through the sync).
      useMatchStore.setState((s) => ({ matches: { m1: { ...s.matches.m1, score: remote, status: 'completed' } } }));
    });
    expect(result.current.conflicts).toHaveLength(1);

    act(() => result.current.resolveConflict('m1'));
    expect(result.current.conflicts).toHaveLength(0);
    expect(useMatchStore.getState().matches.m1.score).toEqual(remote);
    expect(useMatchStore.getState().matches.m1.status).toBe('completed');
  });

  it('offers no "Keep Mine" in the banner', () => {
    seed();
    render(
      <ConflictBanner
        conflicts={[{ matchId: 'm1', localScore: empty, remoteScore: remote, timestamp: 'x' }]}
        onResolve={() => {}}
        onDismiss={() => {}}
      />
    );
    expect(screen.queryByText(/keep mine/i)).toBeNull();
    expect(screen.getByRole('button', { name: /use remote version/i })).toBeTruthy();
    expect(screen.getByText(/re-enter your score/i)).toBeTruthy();
  });
});
