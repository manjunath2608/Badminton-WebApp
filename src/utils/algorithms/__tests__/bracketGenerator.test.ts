import { describe, expect, it } from 'vitest';
import {
  advanceWinner,
  generateKnockoutBracket,
  getBracketPlacementStatus,
  getLockedDependentBracketSlot,
} from '../bracketGenerator';
import { BracketSlot, GroupStanding, KnockoutBracket, Match, MatchStage } from '../../../types';

function standing(pairId: string, rank: number): GroupStanding {
  return {
    pairId,
    teamName: pairId,
    played: 1,
    wins: 1,
    losses: 0,
    setsWon: 2,
    setsLost: 0,
    setDifference: 2,
    pointsFor: 30,
    pointsAgainst: 15,
    pointDifference: 15,
    rank,
    qualified: true,
  };
}

function standingsByGroup(groups: Record<string, string[]>): Map<string, GroupStanding[]> {
  return new Map(
    Object.entries(groups).map(([groupName, pairIds]) => [
      groupName,
      pairIds.map((pairId, idx) => standing(pairId, idx + 1)),
    ])
  );
}

function emptyMatch(id: string, tournamentId: string, stage: MatchStage): Match {
  return {
    id,
    tournamentId,
    pair1Id: '',
    pair2Id: '',
    score: {
      sets: [],
      setsWonByPair1: 0,
      setsWonByPair2: 0,
      totalPointsPair1: 0,
      totalPointsPair2: 0,
      isComplete: false,
    },
    status: 'scheduled',
    stage,
    createdAt: '2026-04-30T00:00:00.000Z',
  };
}

function scoreMatch(match: Match, winnerId: string): Match {
  const pair1Wins = match.pair1Id === winnerId;
  return {
    ...match,
    status: 'completed',
    score: {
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
    },
    completedAt: '2026-04-30T00:05:00.000Z',
  };
}

function getMatch(slot: BracketSlot | undefined, matches: Match[]): Match {
  const match = slot?.matchId ? matches.find((m) => m.id === slot.matchId) : undefined;
  if (!match) throw new Error(`Missing match for ${slot?.stage || 'unknown'} slot`);
  return match;
}

function getLoser(match: Match, winnerId: string): string {
  return winnerId === match.pair1Id ? match.pair2Id : match.pair1Id;
}

function completeAndAdvance(
  bracket: KnockoutBracket,
  matches: Match[],
  match: Match,
  winnerId: string
): { bracket: KnockoutBracket; matches: Match[] } {
  const completedMatch = scoreMatch(match, winnerId);
  const matchesWithScore = matches.map((m) => (m.id === match.id ? completedMatch : m));
  const loserId = getLoser(completedMatch, winnerId);
  const { updatedBracket, updatedMatches } = advanceWinner(
    bracket,
    match.id,
    winnerId,
    loserId,
    matchesWithScore
  );

  return { bracket: updatedBracket, matches: updatedMatches };
}

describe('generateKnockoutBracket placement rules', () => {
  it('completes a 2-team final without any third-place expectation', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({ A: ['a1', 'a2'] }),
      ['A'],
      true,
      2
    );
    const finalSlot = state.bracket.slots.find((slot) => slot.stage === 'final');
    const thirdPlaceSlot = state.bracket.slots.find((slot) => slot.stage === 'third_place');

    expect(finalSlot).toBeDefined();
    expect(thirdPlaceSlot).toBeUndefined();

    const finalMatch = getMatch(finalSlot, state.matches);
    const completed = completeAndAdvance(state.bracket, state.matches, finalMatch, finalMatch.pair1Id);
    const placement = getBracketPlacementStatus(completed.bracket, completed.matches);

    expect(placement).toMatchObject({
      championId: finalMatch.pair1Id,
      runnerUpId: finalMatch.pair2Id,
      thirdPlaceId: undefined,
      finalComplete: true,
      thirdPlaceMatchRequired: false,
      thirdPlacePending: false,
      complete: true,
    });
  });

  it('auto-resolves third place in a 3-team bracket instead of creating an impossible playoff', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({ A: ['a1'], B: ['b1'], C: ['c1'] }),
      ['A', 'B', 'C'],
      true,
      1
    );
    const semifinalSlots = state.bracket.slots.filter((slot) => slot.stage === 'semifinal');
    const playableSemifinal = semifinalSlots.find((slot) => slot.pair1Id && slot.pair2Id);
    const byeSemifinal = semifinalSlots.find((slot) => slot.winnerId && !(slot.pair1Id && slot.pair2Id));

    expect(state.bracket.slots.some((slot) => slot.stage === 'third_place')).toBe(false);
    expect(playableSemifinal).toBeDefined();
    expect(byeSemifinal).toBeDefined();

    const semifinalMatch = getMatch(playableSemifinal, state.matches);
    const semifinalLoserId = semifinalMatch.pair2Id;
    const afterSemifinal = completeAndAdvance(
      state.bracket,
      state.matches,
      semifinalMatch,
      semifinalMatch.pair1Id
    );
    const finalSlot = afterSemifinal.bracket.slots.find((slot) => slot.stage === 'final');
    const finalMatch = getMatch(finalSlot, afterSemifinal.matches);
    const completed = completeAndAdvance(
      afterSemifinal.bracket,
      afterSemifinal.matches,
      finalMatch,
      finalMatch.pair1Id
    );
    const placement = getBracketPlacementStatus(completed.bracket, completed.matches);

    expect(placement.thirdPlaceId).toBe(semifinalLoserId);
    expect(placement.thirdPlaceMatchRequired).toBe(false);
    expect(placement.thirdPlacePending).toBe(false);
    expect(placement.complete).toBe(true);
  });

  it('does not let a 4-team final close the tournament until the third-place playoff is scored', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({ A: ['a1'], B: ['b1'], C: ['c1'], D: ['d1'] }),
      ['A', 'B', 'C', 'D'],
      true,
      1
    );

    expect(state.bracket.slots.some((slot) => slot.stage === 'third_place')).toBe(true);

    let bracket = state.bracket;
    let matches = state.matches;
    const initialSemifinalSlots = bracket.slots.filter((slot) => slot.stage === 'semifinal');

    initialSemifinalSlots.forEach((slot) => {
      const match = getMatch(slot, matches);
      const result = completeAndAdvance(bracket, matches, match, match.pair1Id);
      bracket = result.bracket;
      matches = result.matches;
    });

    const beforeFinal = getBracketPlacementStatus(bracket, matches);
    expect(beforeFinal.finalComplete).toBe(false);
    expect(beforeFinal.thirdPlaceMatchRequired).toBe(true);
    expect(beforeFinal.thirdPlacePending).toBe(false);
    expect(beforeFinal.complete).toBe(false);

    const finalSlot = bracket.slots.find((slot) => slot.stage === 'final');
    const finalMatch = getMatch(finalSlot, matches);
    ({ bracket, matches } = completeAndAdvance(bracket, matches, finalMatch, finalMatch.pair1Id));

    const beforeThirdPlace = getBracketPlacementStatus(bracket, matches);
    expect(beforeThirdPlace.finalComplete).toBe(true);
    expect(beforeThirdPlace.thirdPlaceMatchRequired).toBe(true);
    expect(beforeThirdPlace.thirdPlacePending).toBe(true);
    expect(beforeThirdPlace.complete).toBe(false);

    const thirdPlaceSlot = bracket.slots.find((slot) => slot.stage === 'third_place');
    const thirdPlaceMatch = getMatch(thirdPlaceSlot, matches);
    ({ bracket, matches } = completeAndAdvance(bracket, matches, thirdPlaceMatch, thirdPlaceMatch.pair1Id));

    const completed = getBracketPlacementStatus(bracket, matches);
    expect(completed.thirdPlaceId).toBe(thirdPlaceMatch.pair1Id);
    expect(completed.thirdPlacePending).toBe(false);
    expect(completed.complete).toBe(true);
  });

  it('builds a direct single-elimination bracket from one all-teams standings lane', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({ All: ['a1', 'b1', 'c1', 'd1'] }),
      ['All'],
      true,
      4
    );

    expect(state.matches.filter((match) => match.stage === 'semifinal')).toHaveLength(2);
    expect(state.matches.filter((match) => match.stage === 'final')).toHaveLength(1);
    expect(state.bracket.slots.some((slot) => slot.stage === 'third_place')).toBe(true);
  });

  it('fills an 8-team playoff from 3 groups using best-next wildcard teams', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({
        A: ['a1', 'a2', 'a3', 'a4'],
        B: ['b1', 'b2', 'b3', 'b4'],
        C: ['c1', 'c2', 'c3', 'c4'],
      }),
      ['A', 'B', 'C'],
      true,
      2,
      { qualifiedTeamsCount: 8 }
    );

    const quarterfinalMatches = state.matches.filter((match) => match.stage === 'quarterfinal');
    const playoffPairIds = new Set(
      quarterfinalMatches.flatMap((match) => [match.pair1Id, match.pair2Id]).filter(Boolean)
    );

    expect(quarterfinalMatches).toHaveLength(4);
    expect(playoffPairIds).toEqual(new Set(['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'c1', 'c2']));
  });

  it('creates direct rank placement matches from one round-robin group', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({ A: ['rank1', 'rank2', 'rank3', 'rank4'] }),
      ['A'],
      true,
      2,
      { placementPlayoffType: 'direct_rank_matches' }
    );

    const finalMatch = getMatch(state.bracket.slots.find((slot) => slot.stage === 'final'), state.matches);
    const thirdPlaceMatch = getMatch(state.bracket.slots.find((slot) => slot.stage === 'third_place'), state.matches);

    expect(state.matches).toHaveLength(2);
    expect(finalMatch).toMatchObject({ pair1Id: 'rank1', pair2Id: 'rank2' });
    expect(thirdPlaceMatch).toMatchObject({ pair1Id: 'rank3', pair2Id: 'rank4' });
  });

  it('detects downstream scored matches before an upstream knockout result is changed', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({ A: ['a1'], B: ['b1'], C: ['c1'], D: ['d1'] }),
      ['A', 'B', 'C', 'D'],
      true,
      1
    );

    let bracket = state.bracket;
    let matches = state.matches;
    const semifinalSlot = bracket.slots.find((slot) => slot.stage === 'semifinal' && slot.position === 0);
    const semifinalMatch = getMatch(semifinalSlot, matches);
    ({ bracket, matches } = completeAndAdvance(bracket, matches, semifinalMatch, semifinalMatch.pair1Id));

    const finalSlot = bracket.slots.find((slot) => slot.stage === 'final');
    const finalMatch = getMatch(finalSlot, matches);
    expect(getLockedDependentBracketSlot(bracket, semifinalSlot!, matches)).toBeUndefined();

    const finalInProgress = {
      ...finalMatch,
      status: 'in_progress' as const,
      score: {
        ...finalMatch.score,
        sets: [{ pair1Points: 5, pair2Points: 3, isComplete: false }],
      },
    };
    const withLiveFinal = matches.map((match) => match.id === finalMatch.id ? finalInProgress : match);

    expect(getLockedDependentBracketSlot(bracket, semifinalSlot!, withLiveFinal)?.stage).toBe('final');
  });

  it('marks first-round bye matches with isBye and keeps real matches unflagged', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({ A: ['a1'], B: ['b1'], C: ['c1'] }),
      ['A', 'B', 'C'],
      false,
      1
    );

    const byeMatches = state.matches.filter((match) => match.isBye);
    expect(byeMatches).toHaveLength(1);
    byeMatches.forEach((match) => {
      expect(match.status).toBe('completed');
      expect(!match.pair1Id || !match.pair2Id).toBe(true);
      expect(match.score.winnerId).toBeTruthy();
    });

    const realMatches = state.matches.filter((match) => !match.isBye);
    realMatches.forEach((match) => expect(match.isBye).toBeUndefined());
  });

  it('self-heals legacy 3-team brackets that already contain a one-sided third-place placeholder', () => {
    const state = generateKnockoutBracket(
      't1',
      standingsByGroup({ A: ['a1'], B: ['b1'], C: ['c1'] }),
      ['A', 'B', 'C'],
      false,
      1
    );
    const legacyThirdPlaceMatch = emptyMatch('legacy-third', 't1', 'third_place');
    const legacyBracket: KnockoutBracket = {
      ...state.bracket,
      slots: [
        ...state.bracket.slots,
        {
          id: 'legacy-third-slot',
          stage: 'third_place',
          position: 0,
          matchId: legacyThirdPlaceMatch.id,
          pair1Source: { stage: 'semifinal', position: 0, result: 'loser' },
          pair2Source: { stage: 'semifinal', position: 1, result: 'loser' },
        },
      ],
    };
    const legacyMatches = [...state.matches, legacyThirdPlaceMatch];
    const playableSemifinal = legacyBracket.slots.find(
      (slot) => slot.stage === 'semifinal' && slot.pair1Id && slot.pair2Id
    );
    const semifinalMatch = getMatch(playableSemifinal, legacyMatches);
    const semifinalLoserId = semifinalMatch.pair2Id;

    let result = completeAndAdvance(
      legacyBracket,
      legacyMatches,
      semifinalMatch,
      semifinalMatch.pair1Id
    );
    const finalSlot = result.bracket.slots.find((slot) => slot.stage === 'final');
    const finalMatch = getMatch(finalSlot, result.matches);
    result = completeAndAdvance(result.bracket, result.matches, finalMatch, finalMatch.pair1Id);

    const placement = getBracketPlacementStatus(result.bracket, result.matches);
    expect(placement.thirdPlaceId).toBe(semifinalLoserId);
    expect(placement.thirdPlaceMatchRequired).toBe(false);
    expect(placement.thirdPlacePending).toBe(false);
    expect(placement.complete).toBe(true);
  });
});

describe('deep brackets (17+ qualifiers)', () => {
  // 5 groups × 4 advancing = 20 qualifiers → 32-slot bracket → 5 rounds
  function twentyTeamBracket() {
    return generateKnockoutBracket(
      't1',
      standingsByGroup({
        A: ['a1', 'a2', 'a3', 'a4'],
        B: ['b1', 'b2', 'b3', 'b4'],
        C: ['c1', 'c2', 'c3', 'c4'],
        D: ['d1', 'd2', 'd3', 'd4'],
        E: ['e1', 'e2', 'e3', 'e4'],
      }),
      ['A', 'B', 'C', 'D', 'E'],
      false,
      4
    );
  }

  it('assigns a distinct stage to every round of a 20-team bracket', () => {
    const state = twentyTeamBracket();

    const slotsByStage = (stage: MatchStage) =>
      state.bracket.slots.filter((slot) => slot.stage === stage);

    expect(slotsByStage('round_of_32')).toHaveLength(16);
    expect(slotsByStage('round_of_16')).toHaveLength(8);
    expect(slotsByStage('quarterfinal')).toHaveLength(4);
    expect(slotsByStage('semifinal')).toHaveLength(2);
    expect(slotsByStage('final')).toHaveLength(1);
  });

  it('never assigns the same stage+position identity to two slots', () => {
    const state = twentyTeamBracket();

    const keys = new Set(state.bracket.slots.map((slot) => `${slot.stage}:${slot.position}`));
    expect(keys.size).toBe(state.bracket.slots.length);
  });

  it('routes a first-round winner into exactly the matching round_of_16 slot', () => {
    const state = twentyTeamBracket();

    // 20 teams in a 32 bracket leaves some playable first-round matches
    const playableSlot = state.bracket.slots.find(
      (slot) => slot.stage === 'round_of_32' && slot.pair1Id && slot.pair2Id
    );
    expect(playableSlot).toBeDefined();

    const firstRoundMatch = getMatch(playableSlot, state.matches);
    const winnerId = firstRoundMatch.pair1Id;
    const { bracket } = completeAndAdvance(state.bracket, state.matches, firstRoundMatch, winnerId);

    const dependents = bracket.slots.filter((slot) =>
      (slot.pair1Source?.stage === 'round_of_32' && slot.pair1Source.position === playableSlot!.position)
      || (slot.pair2Source?.stage === 'round_of_32' && slot.pair2Source.position === playableSlot!.position)
    );
    expect(dependents).toHaveLength(1);
    const target = dependents[0];
    expect(target.stage).toBe('round_of_16');

    const seatedInTarget = target.pair1Source?.stage === 'round_of_32'
      && target.pair1Source.position === playableSlot!.position
      ? target.pair1Id
      : target.pair2Id;
    expect(seatedInTarget).toBe(winnerId);

    // No other slot may receive the winner (this is what collided pre-fix)
    const polluted = bracket.slots.filter((slot) =>
      slot.id !== playableSlot!.id
      && slot.id !== target.id
      && (slot.pair1Id === winnerId || slot.pair2Id === winnerId)
    );
    expect(polluted).toHaveLength(0);
  });
});

describe('first-round same-group separation', () => {
  function build(numGroups: number, advancing: number, perGroup: number, wildcards = 0) {
    const names = Array.from({ length: numGroups }, (_, i) => String.fromCharCode(65 + i));
    const groups: Record<string, string[]> = {};
    names.forEach((g) => {
      groups[g] = Array.from({ length: perGroup }, (_, r) => `${g}${r + 1}`);
    });
    const result = generateKnockoutBracket('t', standingsByGroup(groups), names, false, advancing, {
      wildcardAdvancers: wildcards,
    });
    const first = result.matches.filter((m) => m.stage === result.bracket.slots[0].stage);
    return { first, total: first.filter((m) => !m.isBye).length, names };
  }
  const grp = (id: string) => id[0];
  function clashCount(first: Match[]) {
    return first.filter((m) => m.pair1Id && m.pair2Id && grp(m.pair1Id) === grp(m.pair2Id)).length;
  }

  it.each([
    [3, 2, 4],
    [2, 3, 4],
    [3, 3, 4],
    [5, 2, 4],
    [6, 2, 4],
    [3, 1, 4],
    [5, 1, 4],
    [6, 3, 4],
    [7, 2, 4],
    [8, 2, 4],
    [8, 3, 4],
    [4, 3, 4],
    [4, 4, 4],
    [3, 4, 5],
  ])('%i groups x %i advancing has no same-group first-round pairs', (g, a, per) => {
    const { first } = build(g, a, per);
    expect(clashCount(first)).toBe(0);
  });

  it('3x2: byes still go to the top seeds (A1, B1)', () => {
    const { first } = build(3, 2, 3);
    const byes = first.filter((m) => m.isBye).map((m) => m.pair1Id || m.pair2Id);
    expect(byes.sort()).toEqual(['A1', 'B1']);
  });

  it('5x2: byes go to the 6 top seeds (5 winners + A2)', () => {
    const { first } = build(5, 2, 3);
    const byes = first.filter((m) => m.isBye).map((m) => m.pair1Id || m.pair2Id);
    expect(byes.length).toBe(6);
    expect(byes.sort()).toEqual(['A1', 'A2', 'B1', 'C1', 'D1', 'E1']);
  });

  it('wildcards: no same-group first-round pairs', () => {
    expect(clashCount(build(3, 1, 4, 3).first)).toBe(0);
    expect(clashCount(build(2, 2, 4, 2).first)).toBe(0);
    expect(clashCount(build(3, 2, 4, 2).first)).toBe(0);
  });

  it('keeps the 4x1 and 4x2 layouts unchanged', () => {
    const f1 = build(4, 1, 3).first.map((m) => [m.pair1Id, m.pair2Id]);
    expect(f1).toEqual([['A1', 'C1'], ['D1', 'B1']]);
    const f2 = build(4, 2, 3).first.map((m) => [m.pair1Id, m.pair2Id]);
    expect(f2).toEqual([['A1', 'D2'], ['C2', 'B1'], ['A2', 'D1'], ['C1', 'B2']]);
  });

  it('single group clash is unavoidable and left alone', () => {
    const { first } = build(1, 4, 4);
    expect(clashCount(first)).toBe(2);
  });
});
