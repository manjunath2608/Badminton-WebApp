import { describe, expect, it } from 'vitest';
import { generateKnockoutBracket } from '../bracketGenerator';
import { compareWildcardCandidates } from '../../qualification';
import { generateKnockoutStage } from '../../plateBracket';
import type { GroupStanding, KnockoutBracket, Match } from '../../../types';

// Groups of N teams; finishing rank r has (N - r) wins. `pd` varies the point
// difference so the per-tier performance order differs from the group letter order.
function standing(pairId: string, rank: number, groupSize: number, pd: number): GroupStanding {
  const played = groupSize - 1;
  const wins = groupSize - rank;
  return {
    pairId, teamName: pairId, played, wins, losses: played - wins,
    setsWon: wins * 2, setsLost: (played - wins) * 2, setDifference: (wins - (played - wins)) * 2,
    pointsFor: 100 + pd, pointsAgainst: 100, pointDifference: pd, rank, qualified: false,
  };
}

const letters = (n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i));

/** pdFor(groupIdx, rankIdx) gives the point difference of that team. */
function groups(numGroups: number, groupSize: number, pdFor: (g: number, r: number) => number = () => 0) {
  const names = letters(numGroups);
  const sbg = new Map<string, GroupStanding[]>(names.map((name, g) => [
    name,
    Array.from({ length: groupSize }, (_, r) => standing(`${name}${r + 1}`, r + 1, groupSize, pdFor(g, r))),
  ]));
  return { sbg, names };
}

/** First-round slot index of every team (2 * position + side). */
function slotIndexOf(bracket: KnockoutBracket): { slotOf: Map<string, number>; size: number; byes: string[] } {
  const firstStage = bracket.slots[0].stage;
  const first = bracket.slots.filter((s) => s.stage === firstStage);
  const slotOf = new Map<string, number>();
  const byes: string[] = [];
  first.forEach((s) => {
    if (s.pair1Id) slotOf.set(s.pair1Id, s.position * 2);
    if (s.pair2Id) slotOf.set(s.pair2Id, s.position * 2 + 1);
    if (!!s.pair1Id !== !!s.pair2Id) byes.push((s.pair1Id || s.pair2Id)!);
  });
  return { slotOf, size: first.length * 2, byes };
}

const bitLength = (x: number) => (x === 0 ? 0 : Math.floor(Math.log2(x)) + 1);

/** Earliest round in which each same-group pair can meet (finalRound = the final). */
function sameGroupMeetings(bracket: KnockoutBracket) {
  const { slotOf, size } = slotIndexOf(bracket);
  const finalRound = Math.log2(size);
  const teams = [...slotOf.keys()];
  const meetings: Array<{ a: string; b: string; round: number }> = [];
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      if (teams[i][0] !== teams[j][0]) continue;
      meetings.push({ a: teams[i], b: teams[j], round: bitLength(slotOf.get(teams[i])! ^ slotOf.get(teams[j])!) });
    }
  }
  return { meetings, finalRound };
}

function expectSameGroupOnlyInFinal(bracket: KnockoutBracket) {
  const { meetings, finalRound } = sameGroupMeetings(bracket);
  const early = meetings.filter((m) => m.round < finalRound);
  expect(early).toEqual([]);
}

function topWinners(sbg: Map<string, GroupStanding[]>, count: number): string[] {
  return [...sbg.values()].map((s) => s[0]).sort(compareWildcardCandidates).slice(0, count).map((s) => s.pairId).sort();
}

// Deterministic per-tier performance shuffles (group index -> point difference).
const permutations: Array<(g: number, r: number) => number> = [
  () => 0,
  (g) => g,                       // last group best
  (g) => -g,                      // first group best
  (g, r) => ((g * 7 + r * 3) % 5) - 2,
  (g, r) => ((g * 5 + r) % 3) * 4 - (r ? g : 0),
  (g, r) => (r === 0 ? [3, -1, 9, 4, -6, 0, 2, 7][g] ?? 0 : [5, 8, -2, 1, 0, 6, -3, 4][g] ?? 0),
];

describe('same-group separation across all rounds (not only the first round)', () => {
  it.each(permutations.map((p, i) => [i, p] as const))(
    'Mixed Doubles 3 groups x 2 advancing (perm %i): same-group teams can only meet in the final',
    (_i, pd) => {
      const { sbg, names } = groups(3, 3, pd);
      const { bracket } = generateKnockoutBracket('t', sbg, names, true, 2);
      expectSameGroupOnlyInFinal(bracket);
      // a bye holder never meets its own runner-up in the semifinal
      const { byes } = slotIndexOf(bracket);
      expect(byes).toHaveLength(2);
    }
  );

  it('Mixed Doubles audit case: A1 (bye) is not drawn against A2 in the semifinal', () => {
    const { sbg, names } = groups(3, 3);
    const { bracket } = generateKnockoutBracket('t', sbg, names, true, 2);
    const qf = bracket.slots.filter((s) => s.stage === 'quarterfinal');
    const topHalf = qf.slice(0, 2).flatMap((s) => [s.pair1Id, s.pair2Id]).filter(Boolean);
    const bottomHalf = qf.slice(2).flatMap((s) => [s.pair1Id, s.pair2Id]).filter(Boolean);
    ['A', 'B', 'C'].forEach((g) => {
      expect(topHalf.filter((id) => id![0] === g)).toHaveLength(1);
      expect(bottomHalf.filter((id) => id![0] === g)).toHaveLength(1);
    });
  });

  it.each(permutations.map((p, i) => [i, p] as const))(
    "Men's Doubles 6 groups x 2 advancing (perm %i): same-group teams can only meet in the final",
    (_i, pd) => {
      const { sbg, names } = groups(6, 3, pd);
      const { bracket } = generateKnockoutBracket('t', sbg, names, true, 2);
      expectSameGroupOnlyInFinal(bracket);
    }
  );

  it.each([
    [2, 2, 3],
    [4, 2, 3],
    [5, 2, 3],
    [7, 2, 3],
    [8, 2, 3],
    [5, 2, 4],
  ])('%i groups x %i advancing (groups of %i): same-group teams only meet in the final', (g, adv, size) => {
    permutations.forEach((pd) => {
      const { sbg, names } = groups(g, size, pd);
      const { bracket } = generateKnockoutBracket('t', sbg, names, true, adv);
      expectSameGroupOnlyInFinal(bracket);
    });
  });

  it.each([
    [2, 3, 4],
    [3, 3, 4],
    [4, 3, 4],
    [6, 3, 4],
  ])('%i groups x %i advancing: no unavoidable early clash in round 1', (g, adv, size) => {
    permutations.forEach((pd) => {
      const { sbg, names } = groups(g, size, pd);
      const { bracket } = generateKnockoutBracket('t', sbg, names, true, adv);
      const { meetings } = sameGroupMeetings(bracket);
      expect(meetings.filter((m) => m.round === 1)).toEqual([]);
    });
  });

  it('wildcards: no first-round same-group pairs', () => {
    [[3, 1, 3], [2, 2, 2], [3, 2, 2]].forEach(([g, adv, wildcards]) => {
      permutations.forEach((pd) => {
        const { sbg, names } = groups(g, 4, pd);
        const { bracket } = generateKnockoutBracket('t', sbg, names, true, adv, { wildcardAdvancers: wildcards });
        const { meetings } = sameGroupMeetings(bracket);
        expect(meetings.filter((m) => m.round === 1)).toEqual([]);
      });
    });
    // 3 groups x 2 + 2 wildcards = 8 (no byes) -> each group has <= 3 teams, halves of 4
    const { sbg, names } = groups(3, 4);
    const { bracket } = generateKnockoutBracket('t', sbg, names, true, 2, { wildcardAdvancers: 2 });
    expect(slotIndexOf(bracket).byes).toEqual([]);
  });

  it('is deterministic', () => {
    const { sbg, names } = groups(6, 3, permutations[3]);
    const a = generateKnockoutBracket('t', sbg, names, true, 2).bracket.slots.map((s) => `${s.stage}${s.position}${s.pair1Id}${s.pair2Id}`);
    const b = generateKnockoutBracket('t', sbg, names, true, 2).bracket.slots.map((s) => `${s.stage}${s.position}${s.pair1Id}${s.pair2Id}`);
    expect(a).toEqual(b);
  });
});

describe('byes go to the best-performing teams, not the earliest group letters', () => {
  it.each(permutations.map((p, i) => [i, p] as const))("Men's Doubles 12 teams (perm %i): 4 byes = 4 best group winners", (_i, pd) => {
    const { sbg, names } = groups(6, 3, pd);
    const { bracket } = generateKnockoutBracket('t', sbg, names, true, 2);
    const { byes } = slotIndexOf(bracket);
    expect(byes.sort()).toEqual(topWinners(sbg, 4));
  });

  it("Men's Doubles: E1 and F1 with the best results get byes; A1 and B1 play round 1", () => {
    const { sbg, names } = groups(6, 3, (g, r) => (r === 0 ? g : 0));
    const { bracket } = generateKnockoutBracket('t', sbg, names, true, 2);
    const byes = slotIndexOf(bracket).byes.sort();
    expect(byes).toEqual(['C1', 'D1', 'E1', 'F1']);
    // the best two winners are on opposite halves
    const { slotOf, size } = slotIndexOf(bracket);
    expect(slotOf.get('F1')! < size / 2).not.toBe(slotOf.get('E1')! < size / 2);
  });

  it.each(permutations.map((p, i) => [i, p] as const))('Mixed Doubles 6 teams (perm %i): 2 byes = 2 best group winners', (_i, pd) => {
    const { sbg, names } = groups(3, 3, pd);
    const { bracket } = generateKnockoutBracket('t', sbg, names, true, 2);
    expect(slotIndexOf(bracket).byes.sort()).toEqual(topWinners(sbg, 2));
  });

  it('equal results fall back to a deterministic order (team name / group order)', () => {
    const { sbg, names } = groups(6, 3);
    const { bracket } = generateKnockoutBracket('t', sbg, names, true, 2);
    expect(slotIndexOf(bracket).byes.sort()).toEqual(['A1', 'B1', 'C1', 'D1']);
  });

  it('4 groups x 1 Shuttle Smashers layout keeps its fixed A v C, B v D semis', () => {
    const { sbg, names } = groups(4, 3, (g) => g);
    const { matches } = generateKnockoutBracket('t', sbg, names, false, 1);
    const semis = matches.filter((m: Match) => m.stage === 'semifinal').map((m) => [m.pair1Id, m.pair2Id]);
    expect(semis).toEqual([['A1', 'C1'], ['D1', 'B1']]);
  });
});

describe('plate bracket seeding', () => {
  const plate = { enabled: true, maxRank: 4, thirdPlacePlayoff: true };

  it.each(permutations.map((p, i) => [i, p] as const))('Mixed plate (3 third places, perm %i): the best 3rd place gets the bye to the final', (_i, pd) => {
    const { sbg, names } = groups(3, 3, pd);
    const r = generateKnockoutStage('t', sbg, names, true, 2, { plate });
    const thirds = [...sbg.values()].map((s) => s[2]).sort(compareWildcardCandidates);
    const { byes } = slotIndexOf(r.plateBracket!);
    expect(byes).toEqual([thirds[0].pairId]);
  });

  it("Men's plate (6 third places): the 2 best 3rd places get the byes", () => {
    const { sbg, names } = groups(6, 3, (g, r) => (r === 2 ? [1, 2, 3, 9, 8, 0][g] : 0));
    const r = generateKnockoutStage('t', sbg, names, true, 2, { plate });
    expect(slotIndexOf(r.plateBracket!).byes.sort()).toEqual(['D3', 'E3']);
  });

  it.each(permutations.map((p, i) => [i, p] as const))('3rd + 4th place plate (perm %i): same-group teams only meet in the plate final', (_i, pd) => {
    const { sbg, names } = groups(3, 4, pd);
    const r = generateKnockoutStage('t', sbg, names, true, 2, { plate });
    expectSameGroupOnlyInFinal(r.plateBracket!);
    const thirds = [...sbg.values()].map((s) => s[2]).sort(compareWildcardCandidates).slice(0, 2).map((s) => s.pairId).sort();
    expect(slotIndexOf(r.plateBracket!).byes.sort()).toEqual(thirds);
  });
});
