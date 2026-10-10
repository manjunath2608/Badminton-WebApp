import { describe, expect, it } from 'vitest';
import type { Court, GroupStanding, Match, Pair, Tournament } from '../../types';
import { generateKnockoutBracket } from '../algorithms/bracketGenerator';
import { autoScheduleMatches } from '../algorithms/matchScheduler';
import { autoAssignMatches } from '../algorithms/courtAssignment';
import {
  advanceMatchWinner,
  findBracketForMatch,
  generateKnockoutStage,
  generatePlateBracket,
  getBracketMatches,
  getKnockoutStageStatus,
  getLockedDependentForMatch,
  getPlateGenerationSettings,
  getPlateLabel,
  isPlateEnabled,
  isPlateStageComplete,
  resetBracketFromMatch,
  splitKnockoutQualifiers,
} from '../plateBracket';
import { getDisplayableTournamentMatches, getTournamentPlacementSummary } from '../tournamentPlacements';
import { deriveTournamentStatus } from '../tournamentProgress';
import { buildTournamentHealthReport } from '../tournamentHealth';
import { buildMatchCommand } from '../../services/matchCommands';

// ─── fixtures ────────────────────────────────────────────────────────────────

function standing(pairId: string, rank: number): GroupStanding {
  return {
    pairId, teamName: pairId, played: 3, wins: 3 - rank + 1, losses: rank - 1,
    setsWon: 4, setsLost: 2, setDifference: 2, pointsFor: 60, pointsAgainst: 50,
    pointDifference: 10, rank, qualified: false,
  };
}

/** Groups by name -> ordered pair ids (finishing order). Ids look like 'A1', 'B3'. */
function groupsOf(sizes: Record<string, number>): Map<string, GroupStanding[]> {
  return new Map(Object.entries(sizes).map(([name, size]) => [
    name,
    Array.from({ length: size }, (_, i) => standing(`${name}${i + 1}`, i + 1)),
  ]));
}

function makeTournament(overrides: Partial<Tournament> = {}, plateEnabled = true): Tournament {
  return {
    id: 't1', name: 'Cat', date: '2026-05-01', venue: 'Hall', numberOfCourts: 4,
    status: 'knockout', format: 'pool_to_bracket',
    settings: {
      pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard',
      pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true,
      knockoutSettings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', ...(plateEnabled ? { plateEnabled: true } : {}) },
    },
    createdAt: '2026-05-01T00:00:00.000Z', updatedAt: '2026-05-01T00:00:00.000Z',
    ...overrides,
  };
}

interface World { tournament: Tournament; matches: Match[] }

function buildWorld(sizes: Record<string, number>, advancing = 2, extra: { plateEnabled?: boolean; maxRank?: number; wildcardAdvancers?: number } = {}): World {
  const standings = groupsOf(sizes);
  const groupNames = Object.keys(sizes).sort();
  const plateEnabled = extra.plateEnabled ?? true;
  const stage = generateKnockoutStage('t1', standings, groupNames, true, advancing, {
    wildcardAdvancers: extra.wildcardAdvancers,
    plate: { enabled: plateEnabled, maxRank: extra.maxRank, thirdPlacePlayoff: true },
  });
  return {
    tournament: makeTournament({ knockoutBracket: stage.bracket, plateBracket: stage.plateBracket }, plateEnabled),
    matches: stage.allMatches,
  };
}

function finishedScore(winnerId: string, pair1Id: string) {
  const p1 = winnerId === pair1Id;
  return {
    sets: [{ pair1Points: p1 ? 21 : 10, pair2Points: p1 ? 10 : 21, isComplete: true, winnerId }],
    setsWonByPair1: p1 ? 1 : 0, setsWonByPair2: p1 ? 0 : 1,
    totalPointsPair1: p1 ? 21 : 10, totalPointsPair2: p1 ? 10 : 21, winnerId, isComplete: true,
  };
}

/** Complete one match (pair1 wins unless a winner is given) and route it. */
function playMatch(world: World, matchId: string, pickWinner?: (m: Match) => string): World {
  const handle = findBracketForMatch(world.tournament, matchId)!;
  const slot = handle.slot;
  const current = world.matches.find((m) => m.id === matchId)!;
  const pair1 = slot.pair1Id || current.pair1Id;
  const pair2 = slot.pair2Id || current.pair2Id;
  const resolved = { ...current, pair1Id: pair1, pair2Id: pair2 };
  const winnerId = pickWinner ? pickWinner(resolved) : pair1;
  const loserId = winnerId === pair1 ? pair2 : pair1;
  const done: Match = { ...resolved, status: 'completed', score: finishedScore(winnerId, pair1), completedAt: 'now' };
  const withResult = world.matches.map((m) => (m.id === matchId ? done : m));
  const routed = advanceMatchWinner(world.tournament, matchId, winnerId, loserId, withResult)!;
  return {
    tournament: {
      ...world.tournament,
      ...(routed.knockoutBracket ? { knockoutBracket: routed.knockoutBracket } : {}),
      ...(routed.plateBracket ? { plateBracket: routed.plateBracket } : {}),
    },
    matches: routed.matches,
  };
}

function playableMatches(world: World, kind: 'main' | 'plate'): Match[] {
  const bracket = kind === 'plate' ? world.tournament.plateBracket : world.tournament.knockoutBracket;
  return getBracketMatches(bracket, world.matches).filter(
    (m) => m.status !== 'completed' && m.status !== 'forfeit' && m.pair1Id && m.pair2Id
  );
}

function playAll(world: World, kind: 'main' | 'plate'): World {
  let next = world;
  for (let guard = 0; guard < 40; guard++) {
    const open = playableMatches(next, kind);
    if (open.length === 0) break;
    next = playMatch(next, open[0].id);
  }
  return next;
}

const namesOf = (ids: string[]) => new Map(ids.map((id) => [id, id]));
const stagesOf = (matches: Match[]) => matches.map((m) => m.stage).sort();

// ─── tests ───────────────────────────────────────────────────────────────────

describe('settings helpers', () => {
  it('is disabled by default and for non pool_to_bracket formats', () => {
    expect(isPlateEnabled(makeTournament({}, false))).toBe(false);
    expect(isPlateEnabled(makeTournament({}, true))).toBe(true);
    expect(isPlateEnabled(makeTournament({ format: 'single_elimination' }, true))).toBe(false);
    expect(isPlateEnabled(makeTournament({ format: undefined }, true))).toBe(true);
    const rr = makeTournament({}, true);
    rr.settings.knockoutFormat = 'round_robin_points';
    expect(isPlateEnabled(rr)).toBe(false);
  });

  it('defaults label to Plate and honours a custom one', () => {
    expect(getPlateLabel(makeTournament())).toBe('Plate');
    const t = makeTournament();
    t.settings.knockoutSettings!.plateLabel = '  Consolation ';
    expect(getPlateLabel(t)).toBe('Consolation');
  });

  it('derives generation settings', () => {
    const t = makeTournament();
    t.settings.knockoutSettings!.plateMaxRank = 4;
    t.settings.knockoutSettings!.plateThirdPlacePlayoff = false;
    expect(getPlateGenerationSettings(t)).toEqual({ enabled: true, maxRank: 4, thirdPlacePlayoff: false });
  });
});

describe('splitKnockoutQualifiers', () => {
  it('splits 2 groups x 4 with 2 advancing into 4 main and 4 plate teams', () => {
    const split = splitKnockoutQualifiers(groupsOf({ A: 4, B: 4 }), ['A', 'B'], 2);
    expect(split.mainQualifiers.map((q) => q.pairId)).toEqual(['A1', 'B1', 'A2', 'B2']);
    expect(split.plateQualifiers.map((q) => q.pairId)).toEqual(['A3', 'B3', 'A4', 'B4']);
    expect(split.plateQualifiers[0]).toMatchObject({ groupName: 'A', groupRank: 3, wildcard: false });
    expect(split.plateStandingsByGroup.get('A')!.map((s) => s.rank)).toEqual([1, 2]);
  });

  it('handles uneven group sizes', () => {
    const split = splitKnockoutQualifiers(groupsOf({ A: 5, B: 3, C: 2 }), ['A', 'B', 'C'], 2);
    expect(split.mainQualifiers).toHaveLength(6);
    expect(split.plateQualifiers.map((q) => q.pairId)).toEqual(['A3', 'B3', 'A4', 'A5']);
  });

  it('keeps wildcards in main and out of the plate', () => {
    const split = splitKnockoutQualifiers(groupsOf({ A: 4, B: 4, C: 4 }), ['A', 'B', 'C'], 1, { wildcardAdvancers: 2 });
    expect(split.mainQualifiers).toHaveLength(5);
    expect(split.mainQualifiers.filter((q) => q.wildcard)).toHaveLength(2);
    const mainIds = new Set(split.mainQualifiers.map((q) => q.pairId));
    expect(split.plateQualifiers.every((q) => !mainIds.has(q.pairId))).toBe(true);
    expect(split.plateQualifiers).toHaveLength(12 - 5);
  });

  it('excludes withdrawn teams and closes ranks', () => {
    const split = splitKnockoutQualifiers(groupsOf({ A: 4, B: 4 }), ['A', 'B'], 2, { excludePairIds: ['A2', 'B4'] });
    expect(split.mainQualifiers.map((q) => q.pairId)).toEqual(['A1', 'B1', 'A3', 'B2']);
    expect(split.plateQualifiers.map((q) => q.pairId)).toEqual(['A4', 'B3']);
  });

  it('restricts the plate to a max in-group rank', () => {
    const split = splitKnockoutQualifiers(groupsOf({ A: 5, B: 5 }), ['A', 'B'], 2, { plateMaxRank: 4 });
    expect(split.plateQualifiers.map((q) => q.pairId)).toEqual(['A3', 'B3', 'A4', 'B4']);
  });
});

describe('generateKnockoutStage', () => {
  it('is identical to generateKnockoutBracket when the plate is disabled', () => {
    const standings = groupsOf({ A: 4, B: 4 });
    const shape = (r: { bracket: { slots: unknown[] }; matches: Match[] }) => ({
      slots: r.bracket.slots.length,
      matches: r.matches.map((m) => `${m.stage}|${m.pair1Id}|${m.pair2Id}|${m.isBye ?? ''}|${'bracket' in m}`),
    });
    const plain = generateKnockoutBracket('t1', standings, ['A', 'B'], true, 2, {});
    const disabled = generateKnockoutStage('t1', standings, ['A', 'B'], true, 2, { plate: { enabled: false } });
    const omitted = generateKnockoutStage('t1', standings, ['A', 'B'], true, 2);
    expect(shape(disabled)).toEqual(shape(plain));
    expect(shape(omitted)).toEqual(shape(plain));
    expect(disabled.plateBracket).toBeUndefined();
    expect(disabled.plateMatches).toEqual([]);
    expect(disabled.matches.every((m) => m.bracket === undefined)).toBe(true);
  });

  it('2 groups x 4, 2 advancing: plate of 4 = 2 semis + final + third place', () => {
    const { tournament, matches } = buildWorld({ A: 4, B: 4 });
    const plate = getBracketMatches(tournament.plateBracket, matches);
    expect(plate).toHaveLength(4);
    expect(stagesOf(plate)).toEqual(['final', 'semifinal', 'semifinal', 'third_place']);
    expect(plate.every((m) => m.bracket === 'plate')).toBe(true);
    const main = getBracketMatches(tournament.knockoutBracket, matches);
    expect(main).toHaveLength(4);
    expect(main.every((m) => m.bracket === undefined)).toBe(true);
    // distinct ids across brackets
    expect(new Set(matches.map((m) => m.id)).size).toBe(matches.length);
    // nobody from the main bracket plays in the plate and vice versa
    const mainTeams = new Set(main.flatMap((m) => [m.pair1Id, m.pair2Id]).filter(Boolean));
    const plateTeams = new Set(plate.flatMap((m) => [m.pair1Id, m.pair2Id]).filter(Boolean));
    expect([...plateTeams].sort()).toEqual(['A3', 'A4', 'B3', 'B4']);
    expect([...mainTeams].some((id) => plateTeams.has(id))).toBe(false);
    // same-group teams are separated in the plate semifinals
    const semis = plate.filter((m) => m.stage === 'semifinal');
    semis.forEach((m) => expect(m.pair1Id[0]).not.toBe(m.pair2Id[0]));
  });

  it('3 groups x 4, 2 advancing: plate of 6 with two byes', () => {
    const { tournament, matches } = buildWorld({ A: 4, B: 4, C: 4 });
    const plate = getBracketMatches(tournament.plateBracket, matches);
    // 4 QF (2 byes) + 2 SF + final + third place
    expect(plate).toHaveLength(8);
    const byes = plate.filter((m) => m.isBye);
    expect(byes).toHaveLength(2);
    expect(byes.every((m) => m.status === 'completed' && m.stage === 'quarterfinal')).toBe(true);
    // bye holders are the top plate seeds (rank-3 finishers)
    const byeTeams = byes.map((m) => m.pair1Id || m.pair2Id);
    byeTeams.forEach((id) => expect(id.endsWith('3')).toBe(true));
    // real QF matches do not pair same-group teams
    plate.filter((m) => m.stage === 'quarterfinal' && !m.isBye)
      .forEach((m) => expect(m.pair1Id[0]).not.toBe(m.pair2Id[0]));
  });

  it('4 groups with 3-5 teams: plate size follows non-qualifiers', () => {
    const { tournament, matches } = buildWorld({ A: 3, B: 4, C: 5, D: 4 });
    const plate = getBracketMatches(tournament.plateBracket, matches);
    // non-qualifiers: 1 + 2 + 3 + 2 = 8 -> QF, SF, F, 3rd = 4+2+1+1
    expect(plate).toHaveLength(8);
    expect(plate.filter((m) => m.isBye)).toHaveLength(0);
    plate.filter((m) => m.stage === 'quarterfinal')
      .forEach((m) => expect(m.pair1Id[0]).not.toBe(m.pair2Id[0]));
  });

  it('odd group sizes (5 and 3)', () => {
    const { tournament, matches } = buildWorld({ A: 5, B: 3 });
    const plate = getBracketMatches(tournament.plateBracket, matches);
    // plate: A3 A4 A5 B3 -> 4 teams
    expect(stagesOf(plate)).toEqual(['final', 'semifinal', 'semifinal', 'third_place']);
  });

  it('applies the plateMaxRank restriction', () => {
    const all = buildWorld({ A: 5, B: 5 });
    const restricted = buildWorld({ A: 5, B: 5 }, 2, { maxRank: 4 });
    expect(getBracketMatches(all.tournament.plateBracket, all.matches).filter((m) => m.stage === 'quarterfinal')).toHaveLength(2 + 2); // 6 teams in 8 draw
    expect(getBracketMatches(restricted.tournament.plateBracket, restricted.matches)).toHaveLength(4);
  });

  it('does not put wildcards into the plate', () => {
    const { tournament, matches } = buildWorld({ A: 4, B: 4, C: 4 }, 1, { wildcardAdvancers: 2 });
    const plateTeams = new Set(
      getBracketMatches(tournament.plateBracket, matches).flatMap((m) => [m.pair1Id, m.pair2Id]).filter(Boolean)
    );
    const mainTeams = getBracketMatches(tournament.knockoutBracket, matches).flatMap((m) => [m.pair1Id, m.pair2Id]).filter(Boolean);
    expect(mainTeams.some((id) => plateTeams.has(id))).toBe(false);
    expect(plateTeams.size).toBe(7);
  });

  it('skips the plate for a single group', () => {
    const { tournament, matches } = buildWorld({ A: 8 });
    expect(tournament.plateBracket).toBeUndefined();
    expect(matches.every((m) => m.bracket === undefined)).toBe(true);
  });

  it('skips the plate for direct rank placement matches', () => {
    const generated = generatePlateBracket('t1', groupsOf({ A: 4, B: 4 }), ['A', 'B'], 2, { placementPlayoffType: 'direct_rank_matches' });
    expect(generated.bracket).toBeUndefined();
  });

  it('skips the plate with fewer than 2 teams, plays a lone final with 2, one bye with 3', () => {
    const one = buildWorld({ A: 3, B: 2 }); // plate: A3 only
    expect(one.tournament.plateBracket).toBeUndefined();

    const two = buildWorld({ A: 3, B: 3 }); // A3, B3
    const twoMatches = getBracketMatches(two.tournament.plateBracket, two.matches);
    expect(twoMatches.map((m) => m.stage)).toEqual(['final']);
    expect(twoMatches[0].bracket).toBe('plate');

    const three = buildWorld({ A: 4, B: 3 }); // A3 A4 B3
    const threeMatches = getBracketMatches(three.tournament.plateBracket, three.matches);
    expect(threeMatches.filter((m) => m.isBye)).toHaveLength(1);
    expect(stagesOf(threeMatches)).toEqual(['final', 'semifinal', 'semifinal']);
  });
});

describe('winner routing and correction stay inside their bracket', () => {
  it('advancing a plate match only changes the plate bracket', () => {
    const world = buildWorld({ A: 4, B: 4 });
    const plateSemi = playableMatches(world, 'plate').find((m) => m.stage === 'semifinal')!;
    const mainBefore = JSON.stringify(world.tournament.knockoutBracket);
    const routed = advanceMatchWinner(world.tournament, plateSemi.id, plateSemi.pair1Id, plateSemi.pair2Id, world.matches)!;
    expect(routed.kind).toBe('plate');
    expect(routed.knockoutBracket).toBeUndefined();
    expect(JSON.stringify(world.tournament.knockoutBracket)).toBe(mainBefore);
    // only plate matches changed their teams
    const changed = routed.matches.filter((m, i) => JSON.stringify(m) !== JSON.stringify(world.matches[i]));
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.every((m) => m.bracket === 'plate')).toBe(true);
  });

  it('advancing a main match leaves plate matches untouched', () => {
    const world = buildWorld({ A: 4, B: 4 });
    const mainSemi = playableMatches(world, 'main').find((m) => m.stage === 'semifinal')!;
    const routed = advanceMatchWinner(world.tournament, mainSemi.id, mainSemi.pair1Id, mainSemi.pair2Id, world.matches)!;
    expect(routed.kind).toBe('main');
    expect(routed.plateBracket).toBeUndefined();
    routed.matches.filter((m) => m.bracket === 'plate').forEach((m) => {
      expect(m).toEqual(world.matches.find((x) => x.id === m.id));
    });
  });

  it('unknown matches are not routed', () => {
    const world = buildWorld({ A: 4, B: 4 });
    expect(advanceMatchWinner(world.tournament, 'nope', 'a', 'b', world.matches)).toBeNull();
    expect(resetBracketFromMatch(world.tournament, 'nope', world.matches)).toBeNull();
  });

  it('correcting a plate match resets only plate matches', () => {
    let world = buildWorld({ A: 4, B: 4 });
    world = playAll(world, 'main');
    world = playAll(world, 'plate');
    const plateSemi = getBracketMatches(world.tournament.plateBracket, world.matches).find((m) => m.stage === 'semifinal')!;
    const reset = resetBracketFromMatch(world.tournament, plateSemi.id, world.matches)!;
    expect(reset.kind).toBe('plate');
    expect(reset.knockoutBracket).toBeUndefined();
    expect(reset.plateBracket).toBeDefined();
    // semifinal itself + final + third place
    expect(reset.affectedMatchIds.length).toBeGreaterThanOrEqual(3);
    const plateIds = new Set(getBracketMatches(world.tournament.plateBracket, world.matches).map((m) => m.id));
    expect(reset.matches.every((m) => plateIds.has(m.id))).toBe(true);
    expect(reset.affectedMatchIds.every((id) => plateIds.has(id))).toBe(true);
  });

  it('correcting a main match does not reset plate results', () => {
    let world = buildWorld({ A: 4, B: 4 });
    world = playAll(world, 'main');
    world = playAll(world, 'plate');
    const mainSemi = getBracketMatches(world.tournament.knockoutBracket, world.matches).find((m) => m.stage === 'semifinal')!;
    const reset = resetBracketFromMatch(world.tournament, mainSemi.id, world.matches)!;
    expect(reset.kind).toBe('main');
    expect(reset.plateBracket).toBeUndefined();
    expect(reset.matches.some((m) => m.bracket === 'plate')).toBe(false);
  });

  it('lock checks are per bracket', () => {
    let world = buildWorld({ A: 4, B: 4 });
    const plateSemi = playableMatches(world, 'plate').find((m) => m.stage === 'semifinal')!;
    const mainSemi = playableMatches(world, 'main').find((m) => m.stage === 'semifinal')!;
    world = playMatch(world, plateSemi.id);
    expect(getLockedDependentForMatch(world.tournament, plateSemi.id, world.matches)).toBeUndefined();
    // finish the plate final path: plate semi 1 now has a locked dependent only after final is played
    world = playAll(world, 'plate');
    expect(getLockedDependentForMatch(world.tournament, plateSemi.id, world.matches)?.stage).toBeDefined();
    // main semifinal has no result yet and no locked dependent, regardless of the plate being done
    expect(getLockedDependentForMatch(world.tournament, mainSemi.id, world.matches)).toBeUndefined();
  });

  it('forfeit command works on a plate match and routes like any result', () => {
    const world = buildWorld({ A: 4, B: 4 });
    const semi = playableMatches(world, 'plate').find((m) => m.stage === 'semifinal')!;
    const stored: Match = world.matches.find((m) => m.id === semi.id)!;
    const result = buildMatchCommand(
      { matches: { [stored.id]: stored }, courts: {}, now: 'now', createEventId: () => 'e1' },
      { type: 'forfeit', matchId: stored.id, winnerId: semi.pair2Id, setsToWin: 1, pointsPerSet: 21 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.nextMatch!.bracket).toBe('plate');
    const routed = advanceMatchWinner(world.tournament, semi.id, semi.pair2Id, semi.pair1Id, world.matches)!;
    expect(routed.kind).toBe('plate');
    const plateFinal = getBracketMatches(routed.plateBracket, routed.matches).find((m) => m.stage === 'final')!;
    expect([plateFinal.pair1Id, plateFinal.pair2Id]).toContain(semi.pair2Id);
  });
});

describe('completion, placements and status', () => {
  it('tournament is complete only when both brackets are finished', () => {
    let world = buildWorld({ A: 4, B: 4 });
    expect(getKnockoutStageStatus(world.tournament, world.matches).complete).toBe(false);

    world = playAll(world, 'main');
    let status = getKnockoutStageStatus(world.tournament, world.matches);
    expect(status.main.complete).toBe(true);
    expect(status.complete).toBe(false);
    expect(isPlateStageComplete(world.tournament, world.matches)).toBe(false);

    let summary = getTournamentPlacementSummary(world.tournament, world.matches, namesOf(['A1', 'A2', 'B1', 'B2', 'A3', 'A4', 'B3', 'B4']));
    expect(summary.complete).toBe(false);
    expect(summary.placements).toEqual([]);
    expect(summary.mainComplete).toBe(true);
    expect(summary.mainPlacements).toHaveLength(3);
    expect(summary.plate?.complete).toBe(false);
    expect(summary.plateWinner).toBeUndefined();
    expect(deriveTournamentStatus(world.tournament, [], world.matches, [])).toBe('knockout');

    world = playAll(world, 'plate');
    status = getKnockoutStageStatus(world.tournament, world.matches);
    expect(status.complete).toBe(true);
    summary = getTournamentPlacementSummary(world.tournament, world.matches, namesOf(['A1', 'A2', 'B1', 'B2', 'A3', 'A4', 'B3', 'B4']));
    expect(summary.complete).toBe(true);
    expect(summary.placements.map((p) => p.place)).toEqual([1, 2, 3]);
    expect(summary.plate).toMatchObject({ label: 'Plate', complete: true });
    expect(summary.plate!.placements.map((p) => p.place)).toEqual([1, 2, 3]);
    expect(summary.plateWinner?.pairId).toBe(summary.plate!.winner!.pairId);
    expect(['A3', 'A4', 'B3', 'B4']).toContain(summary.plateWinner!.pairId);
    // main podium is made of main teams only
    summary.placements.forEach((p) => expect(['A1', 'A2', 'B1', 'B2']).toContain(p.pairId));
    expect(deriveTournamentStatus(world.tournament, [], world.matches, [])).toBe('completed');
  });

  it('plate with 3 teams awards third automatically via the bye path', () => {
    let world = buildWorld({ A: 4, B: 3 });
    world = playAll(world, 'main');
    world = playAll(world, 'plate');
    const summary = getTournamentPlacementSummary(world.tournament, world.matches, namesOf(['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3']));
    expect(summary.complete).toBe(true);
    expect(summary.plate!.placements.map((p) => p.place)).toEqual([1, 2, 3]);
  });

  it('plate with a lone final has winner and runner-up only', () => {
    let world = buildWorld({ A: 3, B: 3 });
    world = playAll(world, 'main');
    world = playAll(world, 'plate');
    const summary = getTournamentPlacementSummary(world.tournament, world.matches, namesOf(['A1', 'A2', 'A3', 'B1', 'B2', 'B3']));
    expect(summary.complete).toBe(true);
    expect(summary.plate!.placements.map((p) => p.place)).toEqual([1, 2]);
  });

  it('uses a custom label in the plate summary', () => {
    let world = buildWorld({ A: 3, B: 3 });
    world.tournament.settings.knockoutSettings!.plateLabel = 'Bowl';
    world = playAll(playAll(world, 'main'), 'plate');
    const summary = getTournamentPlacementSummary(world.tournament, world.matches, namesOf(['A1', 'A2', 'A3', 'B1', 'B2', 'B3']));
    expect(summary.plate!.label).toBe('Bowl');
  });

  it('plate disabled: summary shape is unchanged (no additive keys)', () => {
    let world = buildWorld({ A: 4, B: 4 }, 2, { plateEnabled: false });
    world = playAll(world, 'main');
    const summary = getTournamentPlacementSummary(world.tournament, world.matches, namesOf(['A1', 'A2', 'B1', 'B2']));
    expect(Object.keys(summary).sort()).toEqual(['complete', 'finalComplete', 'pendingThirdPlace', 'placements', 'source']);
    expect(summary.complete).toBe(true);
    expect(deriveTournamentStatus(world.tournament, [], world.matches, [])).toBe('completed');
  });

  it('displayable matches resolve plate slot teams', () => {
    let world = buildWorld({ A: 4, B: 4 });
    // The plate final only becomes displayable (both teams known) once both semifinals are in.
    playableMatches(world, 'plate').filter((m) => m.stage === 'semifinal').forEach((semi) => {
      world = playMatch(world, semi.id);
    });
    const displayable = getDisplayableTournamentMatches(world.tournament, world.matches);
    expect(displayable.some((m) => m.bracket === 'plate' && m.stage === 'final' && (m.pair1Id && m.pair2Id))).toBe(true);
  });
});

describe('scheduling', () => {
  const courts: Court[] = [1, 2, 3, 4].map((n) => ({
    id: `c${n}`, tournamentId: 't1', name: `Court ${n}`, status: 'available', matchesPlayed: 0,
  })) as Court[];

  it('schedules main and plate matches together, never double-booking a team, and skips TBD matches', () => {
    const { matches } = buildWorld({ A: 4, B: 4 });
    const plan = autoScheduleMatches(matches, courts, { startTime: '2026-05-01T09:00:00', matchMinutes: 20 });
    const byId = new Map(matches.map((m) => [m.id, m]));
    const scheduled = plan.map((p) => byId.get(p.matchId)!);
    // only the 4 first-round matches (2 main semis + 2 plate semis) have both teams
    expect(scheduled).toHaveLength(4);
    expect(scheduled.filter((m) => m.bracket === 'plate')).toHaveLength(2);
    expect(scheduled.every((m) => m.pair1Id && m.pair2Id)).toBe(true);
    // 4 courts, disjoint teams -> same time slot
    expect(new Set(plan.map((p) => p.scheduledTime)).size).toBe(1);
    expect(new Set(plan.map((p) => p.courtId)).size).toBe(4);
  });

  it('avoids pair conflicts within a slot', () => {
    const base = buildWorld({ A: 4, B: 4 }).matches.filter((m) => m.pair1Id && m.pair2Id);
    const clash: Match = { ...base[0], id: 'clash', pair1Id: base[0].pair1Id };
    const plan = autoScheduleMatches([...base, clash], courts, { startTime: '2026-05-01T09:00:00' });
    const slotOf = new Map(plan.map((p) => [p.matchId, p.scheduledTime]));
    expect(slotOf.get('clash')).not.toBe(slotOf.get(base[0].id));
  });

  it('puts main before plate within the same stage', () => {
    const { matches } = buildWorld({ A: 4, B: 4 });
    const plan = autoScheduleMatches(matches, [courts[0]], { startTime: '2026-05-01T09:00:00' });
    const byId = new Map(matches.map((m) => [m.id, m]));
    const brackets = plan.map((p) => byId.get(p.matchId)!.bracket ?? 'main');
    expect(brackets).toEqual(['main', 'main', 'plate', 'plate']);
  });

  it('auto court assignment skips matches with an unknown team', () => {
    const { matches } = buildWorld({ A: 4, B: 4 });
    const assigned = autoAssignMatches(matches, courts);
    const byId = new Map(matches.map((m) => [m.id, m]));
    [...assigned.keys()].forEach((id) => {
      expect(byId.get(id)!.pair1Id && byId.get(id)!.pair2Id).toBeTruthy();
    });
  });
});

describe('health diagnostics', () => {
  const pairsFor = (ids: string[]): Pair[] => ids.map((id) => ({
    id, teamName: id, tournamentId: 't1', isActive: true,
    player1: { id: `${id}a`, name: id }, player2: { id: `${id}b`, name: id }, createdAt: 'x',
  }) as Pair);
  const allIds = ['A1', 'A2', 'A3', 'A4', 'B1', 'B2', 'B3', 'B4'];

  it('a freshly generated main+plate event is healthy (TBD matches are fine)', () => {
    const { tournament, matches } = buildWorld({ A: 4, B: 4 });
    const report = buildTournamentHealthReport({ tournament, pairs: pairsFor(allIds), matches, groups: [], courts: [] });
    expect(report.issues).toEqual([]);
  });

  it('flags plate slots that point to a missing match', () => {
    const { tournament, matches } = buildWorld({ A: 4, B: 4 });
    const plateIds = new Set(tournament.plateBracket!.slots.map((s) => s.matchId));
    const report = buildTournamentHealthReport({
      tournament, pairs: pairsFor(allIds), groups: [], courts: [],
      matches: matches.filter((m) => !plateIds.has(m.id) || m.stage !== 'final'),
    });
    expect(report.issues.map((i) => i.type)).toContain('plate_bracket_missing_match');
    expect(report.criticalCount).toBeGreaterThan(0);
  });

  it('flags orphaned plate matches when the plate bracket is gone', () => {
    const { tournament, matches } = buildWorld({ A: 4, B: 4 });
    const report = buildTournamentHealthReport({
      tournament: { ...tournament, plateBracket: undefined }, pairs: pairsFor(allIds), matches, groups: [], courts: [],
    });
    const orphaned = report.issues.filter((i) => i.type === 'plate_match_orphaned');
    expect(orphaned).toHaveLength(4);
  });

  it('flags a bracket slot pointing at the other bracket\'s match', () => {
    const { tournament, matches } = buildWorld({ A: 4, B: 4 });
    const swapped = matches.map((m) => (tournament.plateBracket!.slots[0].matchId === m.id ? { ...m, bracket: undefined } : m));
    const report = buildTournamentHealthReport({ tournament, pairs: pairsFor(allIds), matches: swapped, groups: [], courts: [] });
    expect(report.issues.map((i) => i.type)).toContain('plate_bracket_wrong_bracket_match');
  });

  it('flags a completed tournament that still has open plate matches', () => {
    let world = buildWorld({ A: 4, B: 4 });
    world = playAll(world, 'main');
    const report = buildTournamentHealthReport({
      tournament: { ...world.tournament, status: 'completed' }, pairs: pairsFor(allIds), matches: world.matches, groups: [], courts: [],
    });
    expect(report.issues.map((i) => i.type)).toContain('completed_with_open_matches');
  });

  it('is healthy after both brackets finish', () => {
    let world = buildWorld({ A: 4, B: 4 });
    world = playAll(playAll(world, 'main'), 'plate');
    const report = buildTournamentHealthReport({
      tournament: { ...world.tournament, status: 'completed' }, pairs: pairsFor(allIds), matches: world.matches, groups: [], courts: [],
    });
    expect(report.issues).toEqual([]);
  });
});
