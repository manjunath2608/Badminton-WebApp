import { describe, expect, it } from 'vitest';
import { KnockoutBracket, Match, MatchScore, Tournament } from '../../types';
import {
  getDisplayableTournamentMatches,
  getTournamentPlacementSummary,
} from '../tournamentPlacements';

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1',
    name: 'Category A',
    date: '2026-04-30',
    venue: 'Arena',
    numberOfCourts: 4,
    status: 'completed',
    settings: {
      pointsPerSet: 15,
      numberOfSets: 3,
      deuceRule: 'no_deuce',
      pairsAdvancingPerGroup: 1,
      thirdPlacePlayoff: true,
    },
    createdAt: '2026-04-30T00:00:00.000Z',
    updatedAt: '2026-04-30T00:00:00.000Z',
    ...overrides,
  };
}

function score(winnerId: string, pair1Wins: boolean): MatchScore {
  return {
    sets: [
      {
        pair1Points: pair1Wins ? 15 : 11,
        pair2Points: pair1Wins ? 11 : 15,
        isComplete: true,
        winnerId,
      },
      {
        pair1Points: pair1Wins ? 15 : 12,
        pair2Points: pair1Wins ? 12 : 15,
        isComplete: true,
        winnerId,
      },
    ],
    setsWonByPair1: pair1Wins ? 2 : 0,
    setsWonByPair2: pair1Wins ? 0 : 2,
    totalPointsPair1: pair1Wins ? 30 : 23,
    totalPointsPair2: pair1Wins ? 23 : 30,
    winnerId,
    isComplete: true,
  };
}

function match(overrides: Partial<Match>): Match {
  return {
    id: 'm1',
    tournamentId: 't1',
    pair1Id: 'a',
    pair2Id: 'b',
    status: 'completed',
    stage: 'final',
    score: score('a', true),
    createdAt: '2026-04-30T00:00:00.000Z',
    completedAt: '2026-04-30T00:05:00.000Z',
    ...overrides,
  };
}

describe('tournament placement helpers', () => {
  const pairNames = new Map([
    ['a', 'Alpha'],
    ['b', 'Bravo'],
    ['c', 'Charlie'],
    ['d', 'Delta'],
  ]);

  it('filters automatic bye matches out of dashboard match lists', () => {
    const bracket: KnockoutBracket = {
      id: 'br1',
      tournamentId: 't1',
      createdAt: '2026-04-30T00:00:00.000Z',
      slots: [
        { id: 's1', stage: 'semifinal', position: 0, matchId: 'playable', pair1Id: 'a', pair2Id: 'b' },
        { id: 's2', stage: 'semifinal', position: 1, matchId: 'bye', pair1Id: 'c', winnerId: 'c' },
      ],
    };
    const matches = [
      match({ id: 'playable', stage: 'semifinal', pair1Id: 'a', pair2Id: 'b' }),
      match({ id: 'bye', stage: 'semifinal', pair1Id: 'c', pair2Id: '', score: score('c', true) }),
    ];

    const displayable = getDisplayableTournamentMatches(tournament({ knockoutBracket: bracket }), matches);

    expect(displayable.map((entry) => entry.id)).toEqual(['playable']);
  });

  it('returns a full bracket podium when final and third-place matches are done', () => {
    const bracket: KnockoutBracket = {
      id: 'br1',
      tournamentId: 't1',
      createdAt: '2026-04-30T00:00:00.000Z',
      slots: [
        { id: 'final-slot', stage: 'final', position: 0, matchId: 'final', pair1Id: 'a', pair2Id: 'b', winnerId: 'a' },
        { id: 'third-slot', stage: 'third_place', position: 0, matchId: 'third', pair1Id: 'c', pair2Id: 'd', winnerId: 'c' },
      ],
    };
    const summary = getTournamentPlacementSummary(
      tournament({ knockoutBracket: bracket }),
      [
        match({ id: 'final', pair1Id: 'a', pair2Id: 'b', stage: 'final', score: score('a', true) }),
        match({ id: 'third', pair1Id: 'c', pair2Id: 'd', stage: 'third_place', score: score('c', true) }),
      ],
      pairNames
    );

    expect(summary.complete).toBe(true);
    expect(summary.placements.map((entry) => [entry.place, entry.teamName])).toEqual([
      [1, 'Alpha'],
      [2, 'Bravo'],
      [3, 'Charlie'],
    ]);
  });

  it('with "plate winner takes 3rd place" the podium is final winner, final loser, plate winner', () => {
    const at = '2026-04-30T00:00:00.000Z';
    const knockoutBracket: KnockoutBracket = {
      id: 'main', tournamentId: 't1', createdAt: at,
      slots: [{ id: 'f', stage: 'final', position: 0, matchId: 'final', pair1Id: 'a', pair2Id: 'b', winnerId: 'b' }],
    };
    const plateBracket: KnockoutBracket = {
      id: 'plate', tournamentId: 't1', createdAt: at,
      slots: [{ id: 'pf', stage: 'final', position: 0, matchId: 'plate-final', pair1Id: 'c', pair2Id: 'd', winnerId: 'd' }],
    };
    const settings = {
      ...tournament().settings,
      knockoutFormat: 'bracket' as const,
      knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' as const, plateEnabled: true, plateWinnerTakesThird: true },
    };
    const t = tournament({ format: 'pool_to_bracket', settings, knockoutBracket, plateBracket });
    const final = match({ id: 'final', pair1Id: 'a', pair2Id: 'b', score: score('b', false) });
    const plateFinal = match({ id: 'plate-final', pair1Id: 'c', pair2Id: 'd', bracket: 'plate', score: score('d', false) });

    const plateOpen = { ...plateBracket, slots: [{ ...plateBracket.slots[0], winnerId: undefined }] };
    const mainOnly = getTournamentPlacementSummary({ ...t, plateBracket: plateOpen }, [final, { ...plateFinal, status: 'scheduled' }], pairNames);
    expect(mainOnly.complete).toBe(false);
    expect(mainOnly.mainPlacements?.map((e) => [e.place, e.teamName])).toEqual([[1, 'Bravo'], [2, 'Alpha']]);

    const done = getTournamentPlacementSummary(t, [final, plateFinal], pairNames);
    expect(done.complete).toBe(true);
    expect(done.placements.map((e) => [e.place, e.teamName])).toEqual([[1, 'Bravo'], [2, 'Alpha'], [3, 'Delta']]);
  });

  it('returns knockout round-robin placements when every final-stage match is complete', () => {
    const summary = getTournamentPlacementSummary(
      tournament({ knockoutBracket: undefined }),
      [
        match({ id: 'rr1', stage: 'knockout_round_robin', pair1Id: 'a', pair2Id: 'b', score: score('a', true) }),
        match({ id: 'rr2', stage: 'knockout_round_robin', pair1Id: 'a', pair2Id: 'c', score: score('a', true) }),
        match({ id: 'rr3', stage: 'knockout_round_robin', pair1Id: 'b', pair2Id: 'c', score: score('b', true) }),
      ],
      pairNames
    );

    expect(summary.source).toBe('knockout_round_robin');
    expect(summary.complete).toBe(true);
    expect(summary.placements.map((entry) => entry.teamName)).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  it('returns a top-three podium for a pure round robin without needing a stored completed status first', () => {
    const summary = getTournamentPlacementSummary(
      tournament({ status: 'group_stage', format: 'round_robin', knockoutBracket: undefined }),
      [
        match({ id: 'g1', stage: 'group', pair1Id: 'a', pair2Id: 'b', score: score('a', true) }),
        match({ id: 'g2', stage: 'group', pair1Id: 'a', pair2Id: 'c', score: score('a', true) }),
        match({ id: 'g3', stage: 'group', pair1Id: 'b', pair2Id: 'c', score: score('b', true) }),
      ],
      pairNames
    );

    expect(summary.source).toBe('overall_results');
    expect(summary.complete).toBe(true);
    expect(summary.placements.map((entry) => [entry.place, entry.teamName])).toEqual([
      [1, 'Alpha'],
      [2, 'Bravo'],
      [3, 'Charlie'],
    ]);
  });

  it('does not award a round-robin podium while any displayable match is still open', () => {
    const summary = getTournamentPlacementSummary(
      tournament({ status: 'group_stage', format: 'round_robin', knockoutBracket: undefined }),
      [
        match({ id: 'g1', stage: 'group', pair1Id: 'a', pair2Id: 'b', score: score('a', true) }),
        match({ id: 'g2', stage: 'group', pair1Id: 'a', pair2Id: 'c', score: score('a', true) }),
        match({ id: 'g3', stage: 'group', pair1Id: 'b', pair2Id: 'c', status: 'scheduled' }),
      ],
      pairNames
    );

    expect(summary.complete).toBe(false);
    expect(summary.placements).toEqual([]);
  });

  it('round-robin podium agrees with group standings in a 3-way head-to-head cycle', () => {
    const summary = getTournamentPlacementSummary(
      tournament({ status: 'group_stage', format: 'round_robin', knockoutBracket: undefined }),
      [
        match({ id: 'g1', stage: 'group', pair1Id: 'a', pair2Id: 'b', score: score('a', true) }),
        match({ id: 'g2', stage: 'group', pair1Id: 'b', pair2Id: 'c', score: score('b', true) }),
        match({ id: 'g3', stage: 'group', pair1Id: 'c', pair2Id: 'a', score: score('c', true) }),
      ],
      pairNames
    );
    expect(summary.placements).toHaveLength(3);
    expect(summary.placements.every((p) => p.tieUnresolved === true)).toBe(true);
  });
});
