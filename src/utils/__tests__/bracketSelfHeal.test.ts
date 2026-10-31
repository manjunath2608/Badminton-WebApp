import { describe, expect, it } from 'vitest';
import type { GroupStanding, KnockoutBracket, Match, Tournament } from '../../types';
import { advanceWinner, reconcileBracketWithMatches } from '../algorithms/bracketGenerator';
import {
  advanceMatchWinner,
  generateKnockoutStage,
  getBracketMatches,
  getKnockoutStageStatus,
  healTournamentBrackets,
} from '../plateBracket';
import { getTournamentPlacementSummary } from '../tournamentPlacements';

function standing(pairId: string, rank: number): GroupStanding {
  return {
    pairId, teamName: pairId, played: 3, wins: 4 - rank, losses: rank - 1, setsWon: 4, setsLost: 2, setDifference: 2,
    pointsFor: 60, pointsAgainst: 50, pointDifference: 10, rank, qualified: false,
  };
}

const NAMES = ['A', 'B', 'C', 'D'];
const standings = new Map(NAMES.map((g) => [g, [1, 2, 3, 4].map((r) => standing(`${g}${r}`, r))]));

function tournamentOf(stage: ReturnType<typeof generateKnockoutStage>): Tournament {
  return {
    id: 't1', name: 'Men', date: '2026-10-31', venue: 'Hall', numberOfCourts: 4, status: 'knockout', format: 'pool_to_bracket',
    settings: {
      pointsPerSet: 30, numberOfSets: 1, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: false,
      knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce', plateEnabled: true, plateMaxRank: 4, plateWinnerTakesThird: true },
    },
    knockoutBracket: stage.bracket, plateBracket: stage.plateBracket,
    createdAt: 'x', updatedAt: 'x',
  };
}

/** 4 groups x 4, 2 advance: main = 8 teams, plate = 8 teams (QF x4, SF x2, final). No third-place matches. */
function newWorld() {
  const stage = generateKnockoutStage('t1', standings, NAMES, false, 2, { plate: { enabled: true, maxRank: 4, thirdPlacePlayoff: false } });
  return { tournament: tournamentOf(stage), matches: stage.allMatches };
}
type World = ReturnType<typeof newWorld>;

const twoNil = (match: Match, winnerId: string): Match => {
  const p1 = winnerId === match.pair1Id;
  return {
    ...match, status: 'completed', completedAt: 'now',
    score: {
      sets: [
        { pair1Points: p1 ? 21 : 9, pair2Points: p1 ? 9 : 21, isComplete: true, winnerId },
        { pair1Points: p1 ? 21 : 12, pair2Points: p1 ? 12 : 21, isComplete: true, winnerId },
      ],
      setsWonByPair1: p1 ? 2 : 0, setsWonByPair2: p1 ? 0 : 2, totalPointsPair1: p1 ? 42 : 21, totalPointsPair2: p1 ? 21 : 42,
      winnerId, isComplete: true,
    },
  };
};

function bracketOf(world: World, kind: 'main' | 'plate') {
  return kind === 'plate' ? world.tournament.plateBracket! : world.tournament.knockoutBracket!;
}

function slotFor(world: World, kind: 'main' | 'plate', stage: string, position: number) {
  return bracketOf(world, kind).slots.find((s) => s.stage === stage && s.position === position)!;
}

/** What the Knockout page does after Save Score: complete the match, advance from the given tournament copy. */
function complete(world: World, stale: Tournament | undefined, kind: 'main' | 'plate', stage: string, position: number, winner: 'p1' | 'p2', legacyWriter = false): World {
  const slot = slotFor(world, kind, stage, position);
  const record = world.matches.find((m) => m.id === slot.matchId)!;
  const resolved = { ...record, pair1Id: slot.pair1Id || record.pair1Id, pair2Id: slot.pair2Id || record.pair2Id };
  const winnerId = winner === 'p1' ? resolved.pair1Id : resolved.pair2Id;
  const loserId = winner === 'p1' ? resolved.pair2Id : resolved.pair1Id;
  const done = twoNil(resolved, winnerId);
  const matches = world.matches.map((m) => (m.id === done.id ? done : m));
  // The tournament copy the writer starts from may be older than the world (a phone that missed updates).
  const base = stale ?? world.tournament;
  const baseBracket = kind === 'plate' ? base.plateBracket : base.knockoutBracket;
  // legacyWriter = the old behaviour: advance the (stale) stored bracket as it is.
  const routed = legacyWriter
    ? (() => {
        const r = advanceWinner(baseBracket!, done.id, winnerId, loserId, getBracketMatches(baseBracket, matches));
        return kind === 'plate'
          ? { matches: r.updatedMatches, plateBracket: r.updatedBracket, knockoutBracket: undefined }
          : { matches: r.updatedMatches, knockoutBracket: r.updatedBracket, plateBracket: undefined };
      })()
    : advanceMatchWinner(base, done.id, winnerId, loserId, getBracketMatches(baseBracket, matches))!;
  const byId = new Map(matches.map((m) => [m.id, m]));
  routed.matches.forEach((m) => { if (m.id !== done.id) byId.set(m.id, m); });
  return {
    matches: [...byId.values()],
    tournament: {
      ...world.tournament,
      ...(routed.knockoutBracket ? { knockoutBracket: routed.knockoutBracket } : {}),
      ...(routed.plateBracket ? { plateBracket: routed.plateBracket } : {}),
    },
  };
}

describe('bracket self-heal', () => {
  it('reproduces the audit: a stale phone writing QF3 loses QF1/SF0 results; reading heals them', () => {
    let world = newWorld();
    const snapshotBeforeQf1 = world.tournament; // an older copy the second phone still holds
    world = complete(world, undefined, 'plate', 'quarterfinal', 0, 'p1');
    world = complete(world, undefined, 'plate', 'quarterfinal', 1, 'p1');
    world = complete(world, undefined, 'plate', 'semifinal', 0, 'p1');
    // The QF3 phone advances from its stale copy and its write wins on the single plateBracket field.
    const stalePhone = complete(world, snapshotBeforeQf1, 'plate', 'quarterfinal', 3, 'p2', true);

    // Match records are all correct (one record each) ...
    const record = (stage: string, position: number) => stalePhone.matches.find((m) => m.id === slotFor(stalePhone, 'plate', stage, position).matchId)!;
    expect(record('semifinal', 0).status).toBe('completed');

    // ... but the stored plate bracket is the stale phone's blob. The slot blob alone lost QF0/QF1/SF0:
    const rawSf0 = slotFor(stalePhone, 'plate', 'semifinal', 0);
    expect(slotFor(stalePhone, 'plate', 'quarterfinal', 0).winnerId).toBeUndefined();
    expect(rawSf0.winnerId).toBeUndefined();
    expect(slotFor(stalePhone, 'plate', 'final', 0).pair1Id).toBeUndefined();
    // Healing from the match records restores every slot.
    const healed = reconcileBracketWithMatches(bracketOf(stalePhone, 'plate'), stalePhone.matches);
    const heal = (stage: string, position: number) => healed.slots.find((s) => s.stage === stage && s.position === position)!;
    expect(heal('quarterfinal', 0).winnerId).toBe(record('quarterfinal', 0).score.winnerId);
    expect(heal('quarterfinal', 1).winnerId).toBe(record('quarterfinal', 1).score.winnerId);
    expect(heal('semifinal', 0).winnerId).toBe(record('semifinal', 0).score.winnerId);
    expect(heal('final', 0).pair1Id).toBe(record('semifinal', 0).score.winnerId);
    expect(heal('semifinal', 1).pair2Id).toBe(record('quarterfinal', 3).score.winnerId);
    expect(rawSf0).toBeDefined();
  });

  it('advancing from a stale tournament copy no longer drops other results (healed on the way in)', () => {
    let world = newWorld();
    const stale = world.tournament;
    world = complete(world, undefined, 'plate', 'quarterfinal', 0, 'p1');
    world = complete(world, undefined, 'plate', 'quarterfinal', 1, 'p1');
    world = complete(world, undefined, 'plate', 'semifinal', 0, 'p1');
    const after = complete(world, stale, 'plate', 'quarterfinal', 3, 'p2');
    const plate = bracketOf(after, 'plate');
    const sf0 = plate.slots.find((s) => s.stage === 'semifinal' && s.position === 0)!;
    const qf0 = plate.slots.find((s) => s.stage === 'quarterfinal' && s.position === 0)!;
    const final = plate.slots.find((s) => s.stage === 'final')!;
    expect(qf0.winnerId).toBeTruthy();
    expect(sf0.winnerId).toBeTruthy();
    expect(final.pair1Id).toBe(sf0.winnerId);
    expect(plate.slots.find((s) => s.stage === 'semifinal' && s.position === 1)!.pair2Id).toBeTruthy();
  });

  it('two near-simultaneous completions from one stale copy keep both results', () => {
    const world0 = newWorld();
    const stale = world0.tournament;
    const worldA = complete(world0, stale, 'plate', 'quarterfinal', 0, 'p1');
    // Phone B also started from the stale copy and writes last: its blob lacks QF0's winner.
    const worldB = complete({ ...worldA, tournament: { ...worldA.tournament, plateBracket: stale.plateBracket } }, stale, 'plate', 'quarterfinal', 1, 'p1', true);
    const stored = bracketOf(worldB, 'plate');
    expect(stored.slots.find((s) => s.stage === 'quarterfinal' && s.position === 0)!.winnerId).toBeUndefined();

    const healed = healTournamentBrackets(worldB.tournament, worldB.matches)!;
    expect(healed.knockoutBracket).toBeUndefined();
    const sf0 = healed.plateBracket!.slots.find((s) => s.stage === 'semifinal' && s.position === 0)!;
    const qf0 = worldB.matches.find((m) => m.id === slotFor(worldB, 'plate', 'quarterfinal', 0).matchId)!;
    const qf1 = worldB.matches.find((m) => m.id === slotFor(worldB, 'plate', 'quarterfinal', 1).matchId)!;
    expect(sf0.pair1Id).toBe(qf0.score.winnerId);
    expect(sf0.pair2Id).toBe(qf1.score.winnerId);
    // Healing is idempotent: a second pass finds nothing to fix.
    expect(healTournamentBrackets({ ...worldB.tournament, plateBracket: healed.plateBracket }, worldB.matches)).toBeNull();
  });

  it('a completed match never shows TBD or a missing winner in placements after healing', () => {
    let world = newWorld();
    const stale = world.tournament;
    // Play the whole plate, then store the stale blob again.
    const order: Array<[string, number]> = [['quarterfinal', 0], ['quarterfinal', 1], ['quarterfinal', 2], ['quarterfinal', 3], ['semifinal', 0], ['semifinal', 1], ['final', 0]];
    order.forEach(([stage, position]) => { world = complete(world, undefined, 'plate', stage, position, 'p1'); });
    const finalSlot = slotFor(world, 'plate', 'final', 0);
    const corrupted: KnockoutBracket = {
      ...bracketOf(world, 'plate'),
      slots: bracketOf(world, 'plate').slots.map((s) => (s.stage === 'final' ? { ...s, pair1Id: undefined, winnerId: undefined } : s)),
    };
    const broken: Tournament = { ...world.tournament, plateBracket: corrupted };
    const names = new Map(world.matches.flatMap((m) => [[m.pair1Id, m.pair1Id], [m.pair2Id, m.pair2Id]] as Array<[string, string]>));
    // Complete the main bracket too so the whole stage is done.
    let full: World = { tournament: broken, matches: world.matches };
    [['quarterfinal', 0], ['quarterfinal', 1], ['quarterfinal', 2], ['quarterfinal', 3], ['semifinal', 0], ['semifinal', 1], ['final', 0]].forEach(([stage, position]) => {
      full = complete(full, undefined, 'main', stage as string, position as number, 'p1');
    });
    full = { ...full, tournament: { ...full.tournament, plateBracket: corrupted } };
    expect(corrupted.slots.find((s) => s.stage === 'final')!.winnerId).toBeUndefined();
    const summary = getTournamentPlacementSummary(full.tournament, full.matches, names);
    expect(summary.plate?.complete).toBe(true);
    expect(summary.plate?.winner?.pairId).toBe(world.matches.find((m) => m.id === finalSlot.matchId)!.score.winnerId);
    expect(summary.complete).toBe(true);
    expect(getKnockoutStageStatus(full.tournament, full.matches).complete).toBe(true);
    const overlaid = getBracketMatches(full.tournament.plateBracket, full.matches).find((m) => m.stage === 'final')!;
    expect(overlaid.pair1Id).toBeTruthy();
    expect(stale).toBeDefined();
  });

  it('never clears: a reset (slot and match both empty) stays empty', () => {
    const world = newWorld();
    const healed = reconcileBracketWithMatches(bracketOf(world, 'plate'), world.matches);
    expect(healed).toBe(bracketOf(world, 'plate'));
  });

  it('keeps a bye winner and returns the same object when nothing is wrong', () => {
    const stage = generateKnockoutStage('t1', new Map(['A', 'B', 'C'].map((g) => [g, [1, 2].map((r) => standing(`${g}${r}`, r))])), ['A', 'B', 'C'], false, 2, {});
    expect(reconcileBracketWithMatches(stage.bracket, stage.allMatches)).toBe(stage.bracket);
  });
});
