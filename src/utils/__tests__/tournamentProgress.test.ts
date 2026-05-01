import { describe, expect, it } from 'vitest';
import { Group, KnockoutBracket, Match, Pair, Tournament } from '../../types';
import { deriveTournamentStatus, shouldSyncDerivedTournamentStatus } from '../tournamentProgress';

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1',
    name: 'Women Doubles',
    date: '2026-04-30',
    venue: 'Arena',
    numberOfCourts: 3,
    status: 'group_stage',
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

function pair(id: string): Pair {
  return {
    id,
    teamName: id.toUpperCase(),
    player1: { id: `${id}-1`, name: `${id} One` },
    player2: { id: `${id}-2`, name: `${id} Two` },
    tournamentId: 't1',
    isActive: true,
    createdAt: '2026-04-30T00:00:00.000Z',
  };
}

function group(id: string, pairIds: string[]): Group {
  return {
    id,
    tournamentId: 't1',
    name: id.toUpperCase(),
    pairIds,
    matchIds: [],
    createdAt: '2026-04-30T00:00:00.000Z',
  };
}

function match(overrides: Partial<Match> = {}): Match {
  return {
    id: 'm1',
    tournamentId: 't1',
    groupId: 'g1',
    pair1Id: 'a',
    pair2Id: 'b',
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
    createdAt: '2026-04-30T00:00:00.000Z',
    ...overrides,
  };
}

function completedMatch(overrides: Partial<Match> = {}): Match {
  const base = match(overrides);
  return {
    ...base,
    status: 'completed',
    score: {
      sets: [
        { pair1Points: 15, pair2Points: 10, isComplete: true, winnerId: base.pair1Id },
        { pair1Points: 15, pair2Points: 12, isComplete: true, winnerId: base.pair1Id },
      ],
      setsWonByPair1: 2,
      setsWonByPair2: 0,
      totalPointsPair1: 30,
      totalPointsPair2: 22,
      winnerId: base.pair1Id,
      isComplete: true,
    },
    completedAt: '2026-04-30T00:05:00.000Z',
  };
}

describe('deriveTournamentStatus', () => {
  const pairs = ['a', 'b', 'c'].map(pair);
  const groups = [group('g1', ['a', 'b', 'c'])];

  it('downgrades a stale completed category when group matches have not started', () => {
    const status = deriveTournamentStatus(
      tournament({ status: 'completed' }),
      groups,
      [
        match({ id: 'm1', pair1Id: 'a', pair2Id: 'b' }),
        match({ id: 'm2', pair1Id: 'a', pair2Id: 'c' }),
        match({ id: 'm3', pair1Id: 'b', pair2Id: 'c' }),
      ],
      pairs
    );

    expect(status).toBe('group_stage');
  });

  it('keeps a finished group stage in group_stage until knockout is actually opened', () => {
    const status = deriveTournamentStatus(
      tournament({ status: 'completed' }),
      groups,
      [
        completedMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b' }),
        completedMatch({ id: 'm2', pair1Id: 'a', pair2Id: 'c' }),
        completedMatch({ id: 'm3', pair1Id: 'b', pair2Id: 'c' }),
      ],
      pairs
    );

    expect(status).toBe('group_stage');
  });

  it('completes pure round-robin tournaments when all group matches are finished', () => {
    const status = deriveTournamentStatus(
      tournament({ status: 'group_stage', format: 'round_robin' }),
      groups,
      [
        completedMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b' }),
        completedMatch({ id: 'm2', pair1Id: 'a', pair2Id: 'c' }),
        completedMatch({ id: 'm3', pair1Id: 'b', pair2Id: 'c' }),
      ],
      pairs
    );

    expect(status).toBe('completed');
  });

  it('keeps pure round-robin tournaments in group_stage until every group match is finished', () => {
    const status = deriveTournamentStatus(
      tournament({ status: 'group_stage', format: 'round_robin' }),
      groups,
      [
        completedMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b' }),
        completedMatch({ id: 'm2', pair1Id: 'a', pair2Id: 'c' }),
        match({ id: 'm3', pair1Id: 'b', pair2Id: 'c' }),
      ],
      pairs
    );

    expect(status).toBe('group_stage');
  });

  it('shows knockout after the organizer advances from completed groups', () => {
    const status = deriveTournamentStatus(
      tournament({ status: 'knockout' }),
      groups,
      [
        completedMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'b' }),
        completedMatch({ id: 'm2', pair1Id: 'a', pair2Id: 'c' }),
        completedMatch({ id: 'm3', pair1Id: 'b', pair2Id: 'c' }),
      ],
      pairs
    );

    expect(status).toBe('knockout');
  });

  it('keeps group_stage while groups are ready to be generated', () => {
    const status = deriveTournamentStatus(
      tournament({ status: 'group_stage' }),
      [],
      [],
      pairs
    );

    expect(status).toBe('group_stage');
  });

  it('routes single-elimination tournaments with enough teams straight to knockout', () => {
    const status = deriveTournamentStatus(
      tournament({ status: 'registration', format: 'single_elimination' }),
      [],
      [],
      pairs
    );

    expect(status).toBe('knockout');
  });

  it('shows completed only when bracket placements are resolved', () => {
    const bracket: KnockoutBracket = {
      id: 'br1',
      tournamentId: 't1',
      createdAt: '2026-04-30T00:00:00.000Z',
      slots: [
        { id: 'final-slot', stage: 'final', position: 0, matchId: 'final', pair1Id: 'a', pair2Id: 'b', winnerId: 'a' },
      ],
    };
    const status = deriveTournamentStatus(
      tournament({ status: 'knockout', knockoutBracket: bracket }),
      groups,
      [
        completedMatch({ id: 'm1', pair1Id: 'a', pair2Id: 'c' }),
        completedMatch({ id: 'final', stage: 'final', groupId: undefined, pair1Id: 'a', pair2Id: 'b' }),
      ],
      pairs
    );

    expect(status).toBe('completed');
  });
});

describe('shouldSyncDerivedTournamentStatus', () => {
  it('does not rewrite a parent Tourny Style tournament from child lane data', () => {
    const parent = tournament({
      tournyStyleEnabled: true,
      childTournamentIds: ['child-1'],
      status: 'registration',
    });

    expect(shouldSyncDerivedTournamentStatus(parent, 'group_stage')).toBe(false);
  });
});
