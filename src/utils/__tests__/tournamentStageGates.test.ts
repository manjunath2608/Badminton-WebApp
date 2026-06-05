import { describe, expect, it } from 'vitest';
import { Group, Match, Pair, Tournament } from '../../types';
import { getKnockoutStageGate } from '../tournamentStageGates';

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1',
    name: 'Tournament',
    date: '2026-05-01',
    venue: 'Arena',
    numberOfCourts: 4,
    status: 'group_stage',
    format: 'pool_to_bracket',
    settings: {
      pointsPerSet: 15,
      numberOfSets: 3,
      deuceRule: 'no_deuce',
      pairsAdvancingPerGroup: 1,
      thirdPlacePlayoff: true,
    },
    createdAt: '2026-05-01T00:00:00.000Z',
    updatedAt: '2026-05-01T00:00:00.000Z',
    ...overrides,
  };
}

function group(id: string, pairIds: string[]): Group {
  return {
    id,
    tournamentId: 't1',
    name: id.toUpperCase(),
    pairIds,
    matchIds: pairIds.length >= 2 ? [`${id}-m1`] : [],
    createdAt: '2026-05-01T00:00:00.000Z',
  };
}

function pair(id: string): Pair {
  return {
    id,
    tournamentId: 't1',
    teamName: id.toUpperCase(),
    player1: { id: `${id}-1`, name: `${id} One` },
    player2: { id: `${id}-2`, name: `${id} Two` },
    isActive: true,
    createdAt: '2026-05-01T00:00:00.000Z',
  };
}

function match(overrides: Partial<Match> = {}): Match {
  return {
    id: 'g1-m1',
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
    createdAt: '2026-05-01T00:00:00.000Z',
    ...overrides,
  };
}

function completedMatch(overrides: Partial<Match> = {}): Match {
  const base = match(overrides);
  return {
    ...base,
    status: 'completed',
    score: {
      sets: [{ pair1Points: 15, pair2Points: 8, isComplete: true, winnerId: base.pair1Id }],
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 15,
      totalPointsPair2: 8,
      winnerId: base.pair1Id,
      isComplete: true,
    },
    completedAt: '2026-05-01T00:10:00.000Z',
  };
}

describe('tournament stage gates', () => {
  const groups = [group('g1', ['a', 'b']), group('g2', ['c', 'd'])];
  const pairs = ['a', 'b', 'c', 'd'].map(pair);

  it('blocks knockout generation until every group match is complete', () => {
    const gate = getKnockoutStageGate(
      tournament(),
      groups,
      [
        completedMatch({ id: 'g1-m1', groupId: 'g1', pair1Id: 'a', pair2Id: 'b' }),
        match({ id: 'g2-m1', groupId: 'g2', pair1Id: 'c', pair2Id: 'd' }),
      ],
      pairs,
      1
    );

    expect(gate.allowed).toBe(false);
    expect(gate.reason).toContain('Finish all group matches first');
  });

  it('keeps knockout locked even if a stale bracket exists before groups are complete', () => {
    const gate = getKnockoutStageGate(
      tournament({
        knockoutBracket: {
          id: 'b1',
          tournamentId: 't1',
          slots: [{ id: 'final', stage: 'final', position: 0 }],
          createdAt: '2026-05-01T00:00:00.000Z',
        },
      }),
      groups,
      [
        completedMatch({ id: 'g1-m1', groupId: 'g1', pair1Id: 'a', pair2Id: 'b' }),
        match({ id: 'g2-m1', groupId: 'g2', pair1Id: 'c', pair2Id: 'd' }),
      ],
      pairs,
      1
    );

    expect(gate.allowed).toBe(false);
  });

  it('allows knockout after group matches are complete and enough teams qualify', () => {
    const gate = getKnockoutStageGate(
      tournament(),
      groups,
      [
        completedMatch({ id: 'g1-m1', groupId: 'g1', pair1Id: 'a', pair2Id: 'b' }),
        completedMatch({ id: 'g2-m1', groupId: 'g2', pair1Id: 'c', pair2Id: 'd' }),
      ],
      pairs,
      1
    );

    expect(gate.allowed).toBe(true);
  });

  it('counts a configured playoff field size when wildcard teams fill the bracket', () => {
    const wildcardTournament = tournament({
      settings: {
        pointsPerSet: 15,
        numberOfSets: 2,
        allowMatchDraws: true,
        deuceRule: 'standard',
        pairsAdvancingPerGroup: 2,
        qualifiedTeamsCount: 8,
        thirdPlacePlayoff: true,
      },
    });
    const wildcardGroups = [
      group('g1', ['a1', 'a2', 'a3', 'a4']),
      group('g2', ['b1', 'b2', 'b3', 'b4']),
      group('g3', ['c1', 'c2', 'c3', 'c4']),
    ];
    const wildcardMatches = wildcardGroups.map((g) => completedMatch({
      id: `${g.id}-m1`,
      groupId: g.id,
      pair1Id: g.pairIds[0],
      pair2Id: g.pairIds[1],
    }));

    const gate = getKnockoutStageGate(
      wildcardTournament,
      wildcardGroups,
      wildcardMatches,
      wildcardGroups.flatMap((g) => g.pairIds.map(pair)),
      2
    );

    expect(gate.allowed).toBe(true);
    expect(gate.progress.qualifiedPairCount).toBe(8);
  });

  it('allows single elimination after registration has at least two active teams', () => {
    const gate = getKnockoutStageGate(
      tournament({ status: 'registration', format: 'single_elimination' }),
      [],
      [],
      pairs.slice(0, 2),
      1
    );

    expect(gate.allowed).toBe(true);
  });

  it('blocks pure round robin because it has no knockout stage', () => {
    const gate = getKnockoutStageGate(
      tournament({ format: 'round_robin' }),
      groups,
      [
        completedMatch({ id: 'g1-m1', groupId: 'g1', pair1Id: 'a', pair2Id: 'b' }),
        completedMatch({ id: 'g2-m1', groupId: 'g2', pair1Id: 'c', pair2Id: 'd' }),
      ],
      pairs,
      1
    );

    expect(gate.allowed).toBe(false);
    expect(gate.reason).toContain('no knockout stage');
  });
});
