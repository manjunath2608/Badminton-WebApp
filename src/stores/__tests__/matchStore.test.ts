import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useMatchStore } from '../matchStore';
import { useCourtStore } from '../courtStore';
import { useScoreHistoryStore } from '../scoreHistoryStore';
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
    vi.restoreAllMocks();
    useMatchStore.setState({ matches: {} });
    useCourtStore.setState({ courts: {} });
    useScoreHistoryStore.setState({ events: {} });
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

  it('rejects self-pair matches when adding in bulk', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    useMatchStore.getState().addMatches([
      createTestMatch({ id: 'm-valid', pair1Id: 'a', pair2Id: 'b' }),
      createTestMatch({ id: 'm-self-bulk', pair1Id: 'same', pair2Id: 'same' }),
    ]);

    expect(useMatchStore.getState().matches['m-valid']).toBeDefined();
    expect(useMatchStore.getState().matches['m-self-bulk']).toBeUndefined();
    expect(consoleSpy).toHaveBeenCalledWith('Cannot create match: pair1 and pair2 are the same');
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

  it('starts a match with history and court assignment', () => {
    useCourtStore.setState({
      courts: {
        c1: {
          id: 'c1',
          tournamentId: 't1',
          name: 'Court 1',
          status: 'available',
          matchesPlayed: 0,
        },
      },
    });
    const match = createTestMatch({ id: 'm-start', courtId: 'c1' });
    useMatchStore.getState().addMatch(match);

    useMatchStore.getState().startMatch('m-start');

    expect(useMatchStore.getState().matches['m-start'].status).toBe('in_progress');
    expect(useCourtStore.getState().courts.c1.status).toBe('in_use');
    expect(useCourtStore.getState().courts.c1.currentMatchId).toBe('m-start');
    const events = useScoreHistoryStore.getState().getEventsByMatch('m-start');
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: 'match_start',
      previousStatus: 'scheduled',
      newStatus: 'in_progress',
    });
  });

  it('rejects completing a match when winner is not one of the participants', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const match = createTestMatch({ id: 'm-invalid-winner' });
    useMatchStore.getState().addMatch(match);

    useMatchStore.getState().completeMatch('m-invalid-winner', {
      sets: [{ pair1Points: 21, pair2Points: 15, isComplete: true }],
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 21,
      totalPointsPair2: 15,
      winnerId: 'not-a-player',
      isComplete: true,
    });

    const result = useMatchStore.getState().matches['m-invalid-winner'];
    expect(result.status).toBe('scheduled');
    expect(result.score.winnerId).toBeUndefined();
    expect(useScoreHistoryStore.getState().getEventsByMatch('m-invalid-winner')).toHaveLength(0);
    expect(consoleSpy).toHaveBeenCalled();
  });

  it('completes a match with history and releases only its assigned court', () => {
    useCourtStore.setState({
      courts: {
        c1: {
          id: 'c1',
          tournamentId: 't1',
          name: 'Court 1',
          status: 'in_use',
          currentMatchId: 'm-court',
          matchesPlayed: 3,
        },
      },
    });
    const match = createTestMatch({ id: 'm-court', status: 'in_progress', courtId: 'c1' });
    useMatchStore.getState().addMatch(match);

    useMatchStore.getState().completeMatch('m-court', {
      sets: [{ pair1Points: 21, pair2Points: 15, isComplete: true }],
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 21,
      totalPointsPair2: 15,
      winnerId: 'p1',
      isComplete: true,
    });

    expect(useMatchStore.getState().matches['m-court'].status).toBe('completed');
    expect(useCourtStore.getState().courts.c1.status).toBe('available');
    expect(useCourtStore.getState().courts.c1.currentMatchId).toBeUndefined();
    expect(useCourtStore.getState().courts.c1.matchesPlayed).toBe(4);
    const events = useScoreHistoryStore.getState().getEventsByMatch('m-court');
    expect(events).toHaveLength(1);
    expect(events[0].type).toBe('match_complete');
  });

  it('does not release a court occupied by another active match', () => {
    const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    useCourtStore.setState({
      courts: {
        c1: {
          id: 'c1',
          tournamentId: 't1',
          name: 'Court 1',
          status: 'in_use',
          currentMatchId: 'other-match',
          matchesPlayed: 0,
        },
      },
    });
    const match = createTestMatch({ id: 'm-stale-court', status: 'in_progress', courtId: 'c1' });
    useMatchStore.getState().addMatch(match);

    useMatchStore.getState().completeMatch('m-stale-court', {
      sets: [{ pair1Points: 21, pair2Points: 12, isComplete: true }],
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 21,
      totalPointsPair2: 12,
      winnerId: 'p1',
      isComplete: true,
    });

    expect(useMatchStore.getState().matches['m-stale-court'].status).toBe('completed');
    expect(useCourtStore.getState().courts.c1.status).toBe('in_use');
    expect(useCourtStore.getState().courts.c1.currentMatchId).toBe('other-match');
    expect(useCourtStore.getState().courts.c1.matchesPlayed).toBe(0);
    expect(consoleSpy).toHaveBeenCalled();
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

  it('bulk schedules only scheduled matches with court and time', () => {
    useMatchStore.getState().addMatches([
      createTestMatch({ id: 'm1', status: 'scheduled' }),
      createTestMatch({ id: 'm2', status: 'completed' }),
    ]);

    useMatchStore.getState().scheduleMatches([
      { matchId: 'm1', courtId: 'c1', scheduledTime: '2026-04-30T09:00:00' },
      { matchId: 'm2', courtId: 'c2', scheduledTime: '2026-04-30T09:25:00' },
    ]);

    expect(useMatchStore.getState().matches.m1.courtId).toBe('c1');
    expect(useMatchStore.getState().matches.m1.scheduledTime).toBe('2026-04-30T09:00:00');
    expect(useMatchStore.getState().matches.m2.courtId).toBeUndefined();
    expect(useMatchStore.getState().matches.m2.scheduledTime).toBeUndefined();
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

  it('deletes selected matches by id', () => {
    useMatchStore.getState().addMatches([
      createTestMatch({ id: 'm1', tournamentId: 't1' }),
      createTestMatch({ id: 'm2', tournamentId: 't1' }),
      createTestMatch({ id: 'm3', tournamentId: 't1' }),
    ]);

    useMatchStore.getState().deleteMatchesByIds(['m1', 'm3']);

    expect(useMatchStore.getState().matches.m1).toBeUndefined();
    expect(useMatchStore.getState().matches.m2).toBeDefined();
    expect(useMatchStore.getState().matches.m3).toBeUndefined();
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

  it('forfeit records walkover sets so standings tally correctly (21-0)', () => {
    // Regression: v7.1.0 fix — forfeit must populate sets, not leave them empty
    const match = createTestMatch({ id: 'm-fft' });
    useMatchStore.getState().addMatch(match);
    useMatchStore.getState().forfeitMatch('m-fft', 'p1');
    const result = useMatchStore.getState().matches['m-fft'];
    expect(result.score.sets.length).toBeGreaterThan(0);
    // Total points must reflect the walkover (winner gets points, loser zero)
    expect(result.score.totalPointsPair1 + result.score.totalPointsPair2).toBeGreaterThan(0);
    expect(result.score.totalPointsPair2).toBe(0);
  });

  it('completing a non-existent match is a no-op (no crash)', () => {
    const score: MatchScore = {
      sets: [], setsWonByPair1: 1, setsWonByPair2: 0,
      totalPointsPair1: 21, totalPointsPair2: 5, isComplete: true, winnerId: 'p1',
    };
    expect(() => useMatchStore.getState().completeMatch('does-not-exist', score)).not.toThrow();
  });

  it('forfeitMatch on a completed match keeps the original winner (idempotent)', () => {
    const match = createTestMatch({ id: 'm-done', status: 'completed', score: {
      sets: [], setsWonByPair1: 2, setsWonByPair2: 0,
      totalPointsPair1: 42, totalPointsPair2: 10, isComplete: true, winnerId: 'p1',
    }});
    useMatchStore.getState().addMatch(match);
    // Attempting to forfeit a completed match should not corrupt state
    useMatchStore.getState().forfeitMatch('m-done', 'p2');
    const result = useMatchStore.getState().matches['m-done'];
    expect(result.status).toBe('completed');
    expect(result.score.isComplete).toBe(true);
    expect(result.score.winnerId).toBe('p1');
    expect(useScoreHistoryStore.getState().getEventsByMatch('m-done')).toHaveLength(0);
  });
});
