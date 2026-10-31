import { afterEach, describe, expect, it } from 'vitest';
import { useCourtStore } from '../../stores/courtStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Group, GroupStanding, Match, Pair, SetScore, Tournament } from '../../types';
import { calculateGroupStandings } from '../algorithms/standingsCalculator';
import { calculateMatchScore, normalizeScoringSettings } from '../scoring/badmintonRules';
import { getForfeitScoring } from '../scoring/forfeitScoring';
import { getWithdrawnPairIds, removeWithdrawnFromStandings } from '../tournamentEligibility';
import { resolveWithdrawnWalkovers } from '../knockoutMaintenance';
import {
  advanceMatchWinner,
  findBracketForMatch,
  generateKnockoutStage,
  getBracketMatches,
  getKnockoutStageStatus,
  getLockedDependentForMatch,
  getPlateGenerationSettings,
  resetBracketFromMatch,
} from '../plateBracket';
import { getTournamentPlacementSummary } from '../tournamentPlacements';
import { deriveTournamentStatus } from '../tournamentProgress';

/**
 * Whole-event scenarios with the live Men's / Mixed knockout settings, played through the real
 * stores and the same post-save pipeline the Knockout page runs (complete -> advance the owning
 * bracket -> walk withdrawn teams through).
 */

const TID = 'life-t';
const stats = { withdrawals: 0, walkovers: 0, forfeits: 0, twoNil: 0, threeSet: 0, byes: 0 };
const KS = { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' as const, plateEnabled: true, plateMaxRank: 4, plateWinnerTakesThird: true };

// Small deterministic RNG so a failing seed can be replayed.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Shape { groups: number; perGroup: number; advancing: number; wildcards?: number }

function setup(shape: Shape, rand: () => number) {
  const tournament: Tournament = {
    id: TID, name: 'Cat', date: '2026-10-31', venue: 'Hall', numberOfCourts: 4, status: 'group_stage', format: 'pool_to_bracket',
    settings: {
      pointsPerSet: 30, numberOfSets: 1, deuceRule: 'no_deuce', pairsAdvancingPerGroup: shape.advancing, thirdPlacePlayoff: true,
      numberOfGroups: shape.groups, knockoutFormat: 'bracket', wildcardAdvancers: shape.wildcards,
      knockoutSettings: { ...KS },
    },
    createdAt: 'x', updatedAt: 'x',
  };
  const pairs: Record<string, Pair> = {};
  const groups: Group[] = [];
  const matches: Record<string, Match> = {};
  const groupNames = Array.from({ length: shape.groups }, (_, i) => String.fromCharCode(65 + i));
  groupNames.forEach((g) => {
    const ids = Array.from({ length: shape.perGroup }, (_, n) => `${g}${n + 1}`);
    ids.forEach((id) => {
      pairs[id] = { id, teamName: id, tournamentId: TID, isActive: true, checkedIn: true, createdAt: 'x', player1: { id: `${id}a`, name: 'P1' }, player2: { id: `${id}b`, name: 'P2' } };
    });
    const matchIds: string[] = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const id = `g-${ids[i]}-${ids[j]}`;
      matchIds.push(id);
      const p1Wins = i < j && rand() < 0.75; // lower number usually wins
      const lo = Math.floor(rand() * 20);
      const winnerId = p1Wins ? ids[i] : ids[j];
      matches[id] = {
        id, tournamentId: TID, pair1Id: ids[i], pair2Id: ids[j], stage: 'group', groupId: `g-${g}`, round: 1, status: 'completed', createdAt: 'x', completedAt: 'x',
        score: {
          sets: [{ pair1Points: p1Wins ? 30 : lo, pair2Points: p1Wins ? lo : 30, isComplete: true, winnerId }],
          setsWonByPair1: p1Wins ? 1 : 0, setsWonByPair2: p1Wins ? 0 : 1,
          totalPointsPair1: p1Wins ? 30 : lo, totalPointsPair2: p1Wins ? lo : 30, winnerId, isComplete: true,
        },
      };
    }
    groups.push({ id: `g-${g}`, tournamentId: TID, name: g, pairIds: ids, matchIds, createdAt: 'x' });
  });
  useTournamentStore.setState({ tournaments: { [TID]: tournament }, activeTournamentId: TID });
  usePairStore.setState({ pairs });
  useMatchStore.setState({ matches });
  useCourtStore.setState({ courts: {} });
  return { tournament, groups, groupNames };
}

/** Same generation call as the Knockout page's Generate button. */
function generate(shape: Shape, groups: Group[], groupNames: string[]) {
  const tournament = useTournamentStore.getState().tournaments[TID];
  const withdrawn = getWithdrawnPairIds(Object.values(usePairStore.getState().pairs));
  const names = new Map(Object.values(usePairStore.getState().pairs).map((p) => [p.id, p.teamName]));
  const sbg = new Map<string, GroupStanding[]>();
  groups.forEach((g) => {
    const ms = useMatchStore.getState().getMatchesByGroup(g.id);
    sbg.set(g.name, removeWithdrawnFromStandings(calculateGroupStandings(g.pairIds, ms, names, shape.advancing), withdrawn, shape.advancing));
  });
  const stage = generateKnockoutStage(TID, sbg, [...groupNames].sort(), tournament.settings.thirdPlacePlayoff ?? true, shape.advancing, {
    wildcardAdvancers: shape.wildcards,
    plate: getPlateGenerationSettings(tournament),
  });
  useMatchStore.getState().addMatches(stage.allMatches);
  useTournamentStore.getState().updateTournament(TID, { knockoutBracket: stage.bracket, ...(stage.plateBracket ? { plateBracket: stage.plateBracket } : {}) });
  return stage;
}

const knockoutScoring = () => {
  const s = useTournamentStore.getState().tournaments[TID].settings;
  return normalizeScoringSettings({ ...s, ...s.knockoutSettings, deuceCap: s.knockoutSettings?.deuceCap, killGamePoints: s.knockoutSettings?.killGamePoints, allowMatchDraws: false });
};

const tournamentNow = () => useTournamentStore.getState().tournaments[TID];
const matchesNow = () => useMatchStore.getState().getMatchesByTournament(TID);

function withdrawnIds() {
  return getWithdrawnPairIds(Object.values(usePairStore.getState().pairs));
}

function persist(brackets: { knockoutBracket?: Tournament['knockoutBracket']; plateBracket?: Tournament['plateBracket'] }) {
  useTournamentStore.getState().updateTournament(TID, {
    ...(brackets.knockoutBracket ? { knockoutBracket: brackets.knockoutBracket } : {}),
    ...(brackets.plateBracket ? { plateBracket: brackets.plateBracket } : {}),
  });
}

function walkWithdrawn() {
  const tournament = tournamentNow();
  const walked = resolveWithdrawnWalkovers(
    { knockoutBracket: tournament.knockoutBracket, plateBracket: tournament.plateBracket },
    withdrawnIds(),
    {
      getMatches: matchesNow,
      forfeit: (match, winnerId) => {
        const { setsToWin, pointsPerSet } = getForfeitScoring(match, tournament.settings);
        return useMatchStore.getState().forfeitMatch(match.id, winnerId, setsToWin, pointsPerSet).ok;
      },
      saveMatches: (list) => useMatchStore.getState().addMatches(list),
    }
  );
  persist(walked);
  stats.walkovers += walked.walkovers.length;
  return walked.walkovers.length;
}

/** The Knockout page's post-Save pipeline for a normal result. Returns an error message when refused. */
function saveResult(matchId: string, sets: SetScore[]): string | undefined {
  const tournament = tournamentNow();
  const handle = findBracketForMatch(tournament, matchId)!;
  const record = useMatchStore.getState().matches[matchId];
  const pair1Id = handle.slot.pair1Id || record.pair1Id;
  const pair2Id = handle.slot.pair2Id || record.pair2Id;
  if (record.status === 'completed') {
    const locked = getLockedDependentForMatch(tournament, matchId, matchesNow());
    if (locked) return 'locked';
  }
  if (pair1Id !== record.pair1Id || pair2Id !== record.pair2Id) useMatchStore.getState().addMatches([{ ...record, pair1Id, pair2Id }]);
  const score = calculateMatchScore(sets, pair1Id, pair2Id, knockoutScoring());
  if (!score.isComplete || !score.winnerId) return 'incomplete';
  if (useMatchStore.getState().startMatch && record.status === 'scheduled') useMatchStore.getState().startMatch(matchId);
  const res = useMatchStore.getState().completeMatch(matchId, score);
  if (!res.ok) return res.message;
  advanceAndWalk(matchId, score.winnerId, pair1Id, pair2Id);
  return undefined;
}

function advanceAndWalk(matchId: string, winnerId: string, pair1Id: string, pair2Id: string) {
  const loserId = winnerId === pair1Id ? pair2Id : pair1Id;
  const tournament = tournamentNow();
  const handle = findBracketForMatch(tournament, matchId)!;
  const routed = advanceMatchWinner(tournament, matchId, winnerId, loserId, getBracketMatches(handle.bracket, matchesNow()))!;
  const latest = new Map(matchesNow().map((m) => [m.id, m]));
  useMatchStore.getState().addMatches(routed.matches.filter((m) => m.id !== matchId && (latest.get(m.id)?.pair1Id !== m.pair1Id || latest.get(m.id)?.pair2Id !== m.pair2Id)));
  persist(routed);
  walkWithdrawn();
  const status = getKnockoutStageStatus(tournamentNow(), matchesNow());
  const t = tournamentNow();
  if (status.complete) useTournamentStore.getState().setTournamentStatus(TID, 'completed');
  else if (t.status === 'completed') useTournamentStore.getState().setTournamentStatus(TID, 'knockout');
}

/** Wizard path: mark withdrawn, forfeit every pending match to its opponent, advance, walk the rest. */
function withdraw(pairId: string) {
  stats.withdrawals++;
  usePairStore.getState().updatePair(pairId, { withdrawnAt: 'now' });
  const tournament = tournamentNow();
  const pending = matchesNow().filter((m) => (m.pair1Id === pairId || m.pair2Id === pairId) && m.status !== 'completed' && m.status !== 'forfeit' && m.status !== 'cancelled');
  pending.forEach((m) => {
    const winnerId = m.pair1Id === pairId ? m.pair2Id : m.pair1Id;
    if (!winnerId) return;
    const { setsToWin, pointsPerSet } = getForfeitScoring(m, tournament.settings);
    useMatchStore.getState().forfeitMatch(m.id, winnerId, setsToWin, pointsPerSet);
    if (findBracketForMatch(tournamentNow(), m.id)) advanceAndWalk(m.id, winnerId, m.pair1Id, m.pair2Id);
  });
  walkWithdrawn();
}

const openPlayable = () => {
  const t = tournamentNow();
  return [t.knockoutBracket, t.plateBracket]
    .flatMap((b) => getBracketMatches(b, matchesNow()))
    .filter((m) => !m.isBye && m.status !== 'completed' && m.status !== 'forfeit' && m.pair1Id && m.pair2Id);
};

function randomSets(rand: () => number, slotP1Wins: boolean): SetScore[] {
  const w = (a: boolean): SetScore => ({ pair1Points: a ? 21 : Math.floor(rand() * 20), pair2Points: a ? Math.floor(rand() * 20) : 21, isComplete: true });
  const threeSets = rand() < 0.4;
  if (threeSets) stats.threeSet++; else stats.twoNil++;
  const empty: SetScore = { pair1Points: 0, pair2Points: 0, isComplete: false };
  if (!threeSets) return [w(slotP1Wins), w(slotP1Wins), empty]; // 2-0, third set left empty
  return slotP1Wins ? [w(true), w(false), w(true)] : [w(false), w(true), w(false)];
}

/** Every finished match's slot carries its winner, slots agree with match records, no duplicate teams in a round. */
function assertConsistent() {
  const t = tournamentNow();
  const all = new Map(matchesNow().map((m) => [m.id, m]));
  [t.knockoutBracket, t.plateBracket].forEach((bracket) => {
    if (!bracket) return;
    const seen = new Map<string, Set<string>>();
    bracket.slots.forEach((slot) => {
      const m = all.get(slot.matchId!);
      expect(m, `match for ${slot.stage}:${slot.position}`).toBeDefined();
      if (m!.status === 'completed' || m!.status === 'forfeit') expect(slot.winnerId, `winner of ${slot.stage}:${slot.position}`).toBe(m!.score.winnerId);
      if (slot.pair1Id && slot.pair1Id === slot.pair2Id) throw new Error('team plays itself');
      const set = seen.get(slot.stage) ?? new Set<string>();
      [slot.pair1Id, slot.pair2Id].forEach((id) => {
        if (!id) return;
        if (slot.stage !== 'third_place') expect(set.has(id), `${id} twice in ${slot.stage}`).toBe(false);
        set.add(id);
      });
      seen.set(slot.stage, set);
    });
  });
}

describe('knockout lifecycle with the live settings', () => {
  afterEach(() => {
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useMatchStore.setState({ matches: {} });
  });

  const shapes: Array<[string, Shape]> = [
    ["Men's 6x3, 2 advance (12 main + 6 plate)", { groups: 6, perGroup: 3, advancing: 2 }],
    ["Men's 6x3, 1 advance + 2 wildcards", { groups: 6, perGroup: 3, advancing: 1, wildcards: 2 }],
    ['Mixed 3x3, 2 advance (6 main + 3 plate)', { groups: 3, perGroup: 3, advancing: 2 }],
    ['Mixed 3x3, 1 advance + 1 wildcard', { groups: 3, perGroup: 3, advancing: 1, wildcards: 1 }],
  ];

  it.each(shapes)('%s: plays to a complete event (2-0 with empty third set, 2-1, walkovers, withdrawals)', (_label, shape) => {
    for (let seed = 1; seed <= 12; seed++) {
      const rand = rng(seed * 7919);
      const { groups, groupNames } = setup(shape, rand);
      const stage = generate(shape, groups, groupNames);
      expect(stage.bracket.slots.length).toBeGreaterThan(0);
      stats.byes += stage.allMatches.filter((m) => m.isBye).length;
      assertConsistent();

      let steps = 0;
      let withdrew = false;
      while (steps++ < 200) {
        const open = openPlayable();
        if (open.length === 0) break;
        const match = open[Math.floor(rand() * open.length)];

        if (!withdrew && steps === 3 && rand() < 0.85) {
          // Someone withdraws mid-bracket: pick a team that is still alive and not in a match being played.
          // Prefer a team waiting for a TBD opponent (a bye holder): that is the walkover-chain case.
          const t = tournamentNow();
          const waiting = [t.knockoutBracket, t.plateBracket].flatMap((b) => b?.slots ?? [])
            .filter((slot) => !slot.winnerId && !!slot.pair1Id !== !!slot.pair2Id)
            .map((slot) => (slot.pair1Id || slot.pair2Id)!);
          const alive = waiting.length > 0 ? waiting : [...new Set(open.flatMap((m) => [m.pair1Id, m.pair2Id]))];
          withdraw(alive[Math.floor(rand() * alive.length)]);
          withdrew = true;
          assertConsistent();
          continue;
        }
        if (rand() < 0.1) {
          const winnerId = rand() < 0.5 ? match.pair1Id : match.pair2Id;
          const { setsToWin, pointsPerSet } = getForfeitScoring(match, tournamentNow().settings);
          const record = useMatchStore.getState().matches[match.id];
          useMatchStore.getState().addMatches([{ ...record, pair1Id: match.pair1Id, pair2Id: match.pair2Id }]);
          stats.forfeits++;
          useMatchStore.getState().forfeitMatch(match.id, winnerId, setsToWin, pointsPerSet);
          advanceAndWalk(match.id, winnerId, match.pair1Id, match.pair2Id);
        } else {
          expect(saveResult(match.id, randomSets(rand, rand() < 0.5)), `seed ${seed} step ${steps}`).toBeUndefined();
        }
        assertConsistent();
      }

      expect(openPlayable(), `seed ${seed} stuck`).toHaveLength(0);
      const t = tournamentNow();
      const status = getKnockoutStageStatus(t, matchesNow());
      expect(status.complete, `seed ${seed} complete`).toBe(true);
      const names = new Map(Object.values(usePairStore.getState().pairs).map((p) => [p.id, p.teamName]));
      const summary = getTournamentPlacementSummary(t, matchesNow(), names);
      expect(summary.complete).toBe(true);
      expect(summary.placements.map((p) => p.place)).toEqual(stage.plateBracket ? [1, 2, 3] : [1, 2, 3].slice(0, summary.placements.length));
      expect(new Set(summary.placements.map((p) => p.pairId)).size).toBe(summary.placements.length);
      expect(t.status).toBe('completed');
      expect(deriveTournamentStatus(t, groups, matchesNow(), Object.values(usePairStore.getState().pairs))).toBe('completed');
      // Champion and 3rd never withdrew (2nd can: a finalist who withdraws before the final loses it by walkover).
      summary.placements.filter((p) => p.place !== 2).forEach((p) => expect(withdrawnIds().has(p.pairId), `withdrawn team on podium (seed ${seed}) place ${p.place} ${p.pairId}`).toBe(false));
      // Walkover matches carry a winner and count as results.
      matchesNow().filter((m) => m.status === 'forfeit').forEach((m) => expect(m.score.winnerId).toBeTruthy());
      useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
      usePairStore.setState({ pairs: {} });
      useMatchStore.setState({ matches: {} });
    }
  });

  it('the scenarios above really exercised byes, walkovers, withdrawals, 2-0 and 2-1', () => {
    expect(stats.byes).toBeGreaterThan(0);
    expect(stats.withdrawals).toBeGreaterThan(3);
    expect(stats.walkovers).toBeGreaterThan(0);
    expect(stats.forfeits).toBeGreaterThan(3);
    expect(stats.twoNil).toBeGreaterThan(20);
    expect(stats.threeSet).toBeGreaterThan(10);
  });

  it('editing a result: re-scoring a completed match with an unplayed next round swaps the winner; a started next round locks it', () => {
    const shape = { groups: 3, perGroup: 3, advancing: 2 };
    const { groups, groupNames } = setup(shape, rng(5));
    generate(shape, groups, groupNames);
    const quarter = openPlayable().find((m) => m.stage === 'quarterfinal' || m.stage === 'semifinal')!;
    expect(saveResult(quarter.id, [
      { pair1Points: 21, pair2Points: 10, isComplete: true }, { pair1Points: 21, pair2Points: 12, isComplete: true }, { pair1Points: 0, pair2Points: 0, isComplete: false },
    ])).toBeUndefined();
    const firstWinner = useMatchStore.getState().matches[quarter.id].score.winnerId;
    // Edit: the other team actually won (2-1).
    expect(saveResult(quarter.id, [
      { pair1Points: 10, pair2Points: 21, isComplete: true }, { pair1Points: 21, pair2Points: 15, isComplete: true }, { pair1Points: 12, pair2Points: 21, isComplete: true },
    ])).toBeUndefined();
    const edited = useMatchStore.getState().matches[quarter.id];
    expect(edited.score.winnerId).not.toBe(firstWinner);
    expect(edited.score.setsWonByPair2).toBe(2);
    const handle = findBracketForMatch(tournamentNow(), quarter.id)!;
    const next = handle.bracket.slots.find((s) => s.pair1Source?.stage === handle.slot.stage && s.pair1Source.position === handle.slot.position
      || s.pair2Source?.stage === handle.slot.stage && s.pair2Source.position === handle.slot.position)!;
    expect([next.pair1Id, next.pair2Id]).toContain(edited.score.winnerId);
    expect([next.pair1Id, next.pair2Id]).not.toContain(firstWinner);
    assertConsistent();

    // Start the next round: the earlier result is locked until the path is reset.
    const nextMatchId = next.matchId!;
    if (next.pair1Id && next.pair2Id) {
      useMatchStore.getState().startMatch(nextMatchId);
      expect(saveResult(quarter.id, [
        { pair1Points: 21, pair2Points: 10, isComplete: true }, { pair1Points: 21, pair2Points: 12, isComplete: true }, { pair1Points: 0, pair2Points: 0, isComplete: false },
      ])).toBe('locked');
      const reset = resetBracketFromMatch(tournamentNow(), quarter.id, matchesNow())!;
      expect(reset.affectedMatchIds).toContain(nextMatchId);
      useMatchStore.getState().addMatches(reset.matches);
      persist(reset);
      expect(useMatchStore.getState().matches[quarter.id].status).toBe('scheduled');
      expect(useMatchStore.getState().matches[nextMatchId].status).toBe('scheduled');
      assertConsistent();
    }
  });
});
