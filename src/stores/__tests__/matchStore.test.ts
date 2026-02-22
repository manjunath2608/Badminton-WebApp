import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useMatchStore } from '../matchStore';
import { Match, MatchScore } from '../../types';

function createTestMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: `match-${Math.random().toString(36).slice(2)}`,
    tournamentId: 't1',
    pair1Id: 'p1',
    pair2Id: 'p2',
    status: 'scheduled',
    stage: 'group',
    score: {
      sets: [],
      setsWonByPair1: 0,
      setsWonByPair2: 0,
      totalPointsPair1: 0,
      totalPointsPair2: 0,
      isComplete: false,
    },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('matchStore', () => {
  beforeEach(() => {
    useMatchStore.setState({ matches: {} });
  });

  it('adds a match', () => {
    const match = createTestMatch({ id: 'm1' });
    useMatchStore.getState().addMatch(match);
    expect(useMatchStore.getState().matches['m1']).toBeDefined();
    expect(useMatchStore.getState().matches['m1'].pair1Id).toBe('p1');
  });

  it('rejects self-pair match', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const match = createTestMatch({ id: 'm-self', pair1Id: 'same', pair2Id: 'same' });
    useMatchStore.getState().addMatch(match);
    expect(useMatchStore.getState().matches['m-self']).toBeUndefined();
    consoleSpy.mockRestore();
  });

  it('adds multiple matches', () => {
    const matches = [
      createTestMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b' }),
      createTestMatch({ id: 'm2', pair1Id: 'c', pair2Id: 'd' }),
    ];
    useMatchStore.getState().addMatches(matches);
    expect(Object.keys(useMatchStore.getState().matches).length).toBe(2);
  });

  it('completes a match', () => {
    const match = createTestMatch({ id: 'm1' });
    useMatchStore.getState().addMatch(match);

    const score: MatchScore = {
      sets: [{ pair1Points: 21, pair2Points: 15, isComplete: true }],
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 21,
      totalPointsPair2: 15,
      winnerId: 'p1',
      isComplete: true,
    };

    useMatchStore.getState().completeMatch('m1', score);
    const result = useMatchStore.getState().matches['m1'];
    expect(result.status).toBe('completed');
    expect(result.score.winnerId).toBe('p1');
    expect(result.completedAt).toBeDefined();
  });

  it('starts a match', () => {
    const match = createTestMatch({ id: 'm1' });
    useMatchStore.getState().addMatch(match);
    useMatchStore.getState().startMatch('m1');
    expect(useMatchStore.getState().matches['m1'].status).toBe('in_progress');
    expect(useMatchStore.getState().matches['m1'].startedAt).toBeDefined();
  });

  it('gets matches by tournament', () => {
    useMatchStore.getState().addMatches([
      createTestMatch({ id: 'm1', tournamentId: 't1' }),
      createTestMatch({ id: 'm2', tournamentId: 't1' }),
      createTestMatch({ id: 'm3', tournamentId: 't2' }),
    ]);

    const t1Matches = useMatchStore.getState().getMatchesByTournament('t1');
    expect(t1Matches.length).toBe(2);
  });

  it('gets matches by group', () => {
    useMatchStore.getState().addMatches([
      createTestMatch({ id: 'm1', groupId: 'g1' }),
      createTestMatch({ id: 'm2', groupId: 'g1' }),
      createTestMatch({ id: 'm3', groupId: 'g2' }),
    ]);

    expect(useMatchStore.getState().getMatchesByGroup('g1').length).toBe(2);
    expect(useMatchStore.getState().getMatchesByGroup('g2').length).toBe(1);
  });

  it('deletes matches by tournament', () => {
    useMatchStore.getState().addMatches([
      createTestMatch({ id: 'm1', tournamentId: 't1' }),
      createTestMatch({ id: 'm2', tournamentId: 't1' }),
      createTestMatch({ id: 'm3', tournamentId: 't2' }),
    ]);

    useMatchStore.getState().deleteMatchesByTournament('t1');
    expect(Object.keys(useMatchStore.getState().matches).length).toBe(1);
    expect(useMatchStore.getState().matches['m3']).toBeDefined();
  });

  it('forfeits a match', () => {
    const match = createTestMatch({ id: 'm1' });
    useMatchStore.getState().addMatch(match);
    useMatchStore.getState().forfeitMatch('m1', 'p1');

    const result = useMatchStore.getState().matches['m1'];
    expect(result.status).toBe('forfeit');
    expect(result.score.winnerId).toBe('p1');
    expect(result.score.isComplete).toBe(true);
  });
});
