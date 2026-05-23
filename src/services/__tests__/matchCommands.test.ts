import { describe, expect, it } from 'vitest';
import type { Court, Match, MatchScore } from '../../types';
import {
  buildMatchCommand,
  buildMatchCommandFirebaseUpdates,
  getCourtCommandRevision,
} from '../matchCommands';
import { getMatchScoreRevision } from '../../utils/scoreRevision';

const now = '2026-05-23T10:00:00.000Z';

function score(overrides: Partial<MatchScore> = {}): MatchScore {
  return {
    sets: [],
    setsWonByPair1: 0,
    setsWonByPair2: 0,
    totalPointsPair1: 0,
    totalPointsPair2: 0,
    isComplete: false,
    ...overrides,
  };
}

function completedScore(winnerId = 'p1'): MatchScore {
  return score({
    sets: [
      { pair1Points: 21, pair2Points: 12, isComplete: true, winnerId },
      { pair1Points: 21, pair2Points: 18, isComplete: true, winnerId },
    ],
    setsWonByPair1: winnerId === 'p1' ? 2 : 0,
    setsWonByPair2: winnerId === 'p2' ? 2 : 0,
    totalPointsPair1: winnerId === 'p1' ? 42 : 30,
    totalPointsPair2: winnerId === 'p2' ? 42 : 30,
    winnerId,
    isComplete: true,
  });
}

function match(overrides: Partial<Match> = {}): Match {
  return {
    id: 'm1',
    tournamentId: 't1',
    pair1Id: 'p1',
    pair2Id: 'p2',
    score: score(),
    status: 'scheduled',
    stage: 'group',
    courtId: 'c1',
    createdAt: '2026-05-23T09:00:00.000Z',
    ...overrides,
  };
}

function court(overrides: Partial<Court> = {}): Court {
  return {
    id: 'c1',
    tournamentId: 't1',
    name: 'Court 1',
    status: 'available',
    matchesPlayed: 0,
    ...overrides,
  };
}

function context(matches: Record<string, Match>, courts: Record<string, Court>) {
  return {
    matches,
    courts,
    now,
    createEventId: () => 'event-1',
  };
}

describe('match command builder', () => {
  it('starts a match with one coherent match, court, and score-history patch', () => {
    const m1 = match();
    const c1 = court();

    const result = buildMatchCommand(context({ m1 }, { c1 }), {
      type: 'start',
      matchId: 'm1',
      expectedRevision: getMatchScoreRevision(m1),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.patch.matches.m1).toMatchObject({
      status: 'in_progress',
      startedAt: now,
    });
    expect(result.patch.courts.c1).toMatchObject({
      status: 'in_use',
      currentMatchId: 'm1',
    });
    expect(result.patch.scoreHistoryEvents['event-1']).toMatchObject({
      type: 'match_start',
      previousStatus: 'scheduled',
      newStatus: 'in_progress',
    });
    expect(buildMatchCommandFirebaseUpdates(result.patch)).toMatchObject({
      'matches/m1': result.patch.matches.m1,
      'courts/c1': result.patch.courts.c1,
      'scoreHistory/event-1': result.patch.scoreHistoryEvents['event-1'],
    });
  });

  it('rejects stale complete commands before producing any patch', () => {
    const m1 = match({ status: 'in_progress', startedAt: now });
    const changed = { ...m1, score: completedScore('p1') };

    const result = buildMatchCommand(context({ m1: changed }, { c1: court() }), {
      type: 'complete',
      matchId: 'm1',
      score: completedScore('p1'),
      expectedRevision: getMatchScoreRevision(m1),
    });

    expect(result).toMatchObject({
      ok: false,
      code: 'stale_match',
      command: 'complete',
    });
  });

  it('completes an in-progress match and releases its active court', () => {
    const m1 = match({ status: 'in_progress', startedAt: now });
    const c1 = court({ status: 'in_use', currentMatchId: 'm1', matchesPlayed: 4 });
    const finalScore = completedScore('p1');

    const result = buildMatchCommand(context({ m1 }, { c1 }), {
      type: 'complete',
      matchId: 'm1',
      score: finalScore,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.patch.matches.m1).toMatchObject({
      score: finalScore,
      status: 'completed',
      completedAt: now,
    });
    expect(result.patch.courts.c1).toMatchObject({
      status: 'available',
      currentMatchId: undefined,
      matchesPlayed: 5,
    });
    expect(result.patch.scoreHistoryEvents['event-1']).toMatchObject({
      type: 'match_complete',
      previousStatus: 'in_progress',
      newStatus: 'completed',
    });
  });

  it('rejects completion with a winner outside the match', () => {
    const result = buildMatchCommand(context({ m1: match() }, { c1: court() }), {
      type: 'complete',
      matchId: 'm1',
      score: completedScore('p3'),
    });

    expect(result).toMatchObject({
      ok: false,
      code: 'invalid_winner',
    });
  });

  it('forfeits a pending match with walkover sets and releases the court', () => {
    const m1 = match({ status: 'in_progress' });
    const c1 = court({ status: 'in_use', currentMatchId: 'm1' });

    const result = buildMatchCommand(context({ m1 }, { c1 }), {
      type: 'forfeit',
      matchId: 'm1',
      winnerId: 'p2',
      setsToWin: 2,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.patch.matches.m1.status).toBe('forfeit');
    expect(result.patch.matches.m1.score).toMatchObject({
      setsWonByPair1: 0,
      setsWonByPair2: 2,
      totalPointsPair1: 0,
      totalPointsPair2: 42,
      winnerId: 'p2',
      isComplete: true,
    });
    expect(result.patch.courts.c1.status).toBe('available');
    expect(result.patch.scoreHistoryEvents['event-1'].type).toBe('match_forfeit');
  });

  it('checks court revisions before releasing a court', () => {
    const c1 = court({ status: 'in_use', currentMatchId: 'm1', matchesPlayed: 2 });
    const staleRevision = getCourtCommandRevision({ ...c1, matchesPlayed: 1 });

    const result = buildMatchCommand(context({}, { c1 }), {
      type: 'release-court',
      courtId: 'c1',
      matchId: 'm1',
      expectedCourtRevision: staleRevision,
    });

    expect(result).toMatchObject({
      ok: false,
      code: 'stale_court',
      command: 'release-court',
    });
  });
});
