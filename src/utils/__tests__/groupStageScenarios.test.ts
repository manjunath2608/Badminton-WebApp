import { describe, expect, it } from 'vitest';
import { distributeIntoGroups, generateRoundRobinMatches, getBalancedGroupCount } from '../algorithms/roundRobinGenerator';
import { calculateGroupStandings, type RankedGroupStanding } from '../algorithms/standingsCalculator';
import { calculateMatchScore } from '../scoring/badmintonRules';
import { getCutLineTies, getQualificationBadges } from '../groupQualification';
import { markWildcardQualification } from '../qualification';
import { removeWithdrawnFromStandings } from '../tournamentEligibility';
import { getGroupStageProgress } from '../tournamentStageGates';
import { generateKnockoutStage } from '../plateBracket';
import type { Group, Match, SetScore, Tournament, TournamentSettings } from '../../types';

/** Shuttle Smashers live settings: groups best of 3 to 15, no deuce, top 2 advance, plate on (3rd of each group). */
const LIVE: TournamentSettings = {
  pointsPerSet: 15,
  numberOfSets: 3,
  deuceRule: 'no_deuce',
  pairsAdvancingPerGroup: 2,
  thirdPlacePlayoff: true,
  numberOfGroups: 0,
};

const tournament = (plateMaxRank = 4): Tournament => ({
  id: 't', name: 'Shuttle Smashers', date: '2026-10-31', venue: 'Hall', numberOfCourts: 6, status: 'group_stage',
  format: 'pool_to_bracket', settings: { ...LIVE, knockoutSettings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', plateEnabled: true, plateMaxRank } as TournamentSettings['knockoutSettings'] },
  createdAt: 'x', updatedAt: 'x',
}) as Tournament;

const set = (a: number, b: number): SetScore => ({ pair1Points: a, pair2Points: b, isComplete: true });
const EMPTY: SetScore = { pair1Points: 0, pair2Points: 0, isComplete: false };

function play(m: Match, sets: SetScore[]): Match {
  return { ...m, status: 'completed', score: calculateMatchScore(sets, m.pair1Id, m.pair2Id, LIVE) };
}
/** Walkover exactly as the withdrawal wizard records it: opponent wins 2-0, 15-0 15-0. */
function walkover(m: Match, winnerId: string): Match {
  const p1 = winnerId === m.pair1Id;
  return {
    ...m,
    status: 'forfeit',
    score: {
      sets: [
        { pair1Points: p1 ? 15 : 0, pair2Points: p1 ? 0 : 15, isComplete: true, winnerId },
        { pair1Points: p1 ? 15 : 0, pair2Points: p1 ? 0 : 15, isComplete: true, winnerId },
      ],
      setsWonByPair1: p1 ? 2 : 0, setsWonByPair2: p1 ? 0 : 2,
      totalPointsPair1: p1 ? 30 : 0, totalPointsPair2: p1 ? 0 : 30, winnerId, isComplete: true,
    },
  };
}
/** The match between x and y, whichever way round the generator stored it. */
const between = (ms: Match[], x: string, y: string) =>
  ms.find((m) => (m.pair1Id === x && m.pair2Id === y) || (m.pair1Id === y && m.pair2Id === x))!;
/** `x` beats `y` 15-`loserPoints` in two straight sets. */
const straight = (m: Match, x: string, loserPoints = 8) =>
  play(m, m.pair1Id === x ? [set(15, loserPoints), set(15, loserPoints)] : [set(loserPoints, 15), set(loserPoints, 15)]);

const names = (ids: string[]) => new Map(ids.map((id) => [id, id.toUpperCase()]));

describe('group generation for the real event shapes', () => {
  it('Men 18 teams: 6 groups of 3, 3 rounds of one match each, 18 matches, every team plays twice', () => {
    const ids = Array.from({ length: 18 }, (_, i) => `p${i + 1}`);
    expect(getBalancedGroupCount(18, 0)).toBe(6);
    expect(getBalancedGroupCount(18, 6)).toBe(6);
    const groups = distributeIntoGroups(ids, 6);
    expect(groups.map((g) => g.length)).toEqual([3, 3, 3, 3, 3, 3]);
    expect(new Set(groups.flat()).size).toBe(18);

    const all = groups.flatMap((g, gi) => generateRoundRobinMatches('t', `g${gi}`, g));
    expect(all).toHaveLength(18);
    groups.forEach((g, gi) => {
      const ms = all.filter((m) => m.groupId === `g${gi}`);
      expect(ms.map((m) => m.round)).toEqual([1, 2, 3]);
      g.forEach((id) => expect(ms.filter((m) => m.pair1Id === id || m.pair2Id === id)).toHaveLength(2));
    });
  });

  it('Mixed 9 teams: 3 groups of 3; the same event with one team gone before generation is 2 groups of 4 (no 2-team group)', () => {
    expect(distributeIntoGroups(Array.from({ length: 9 }, (_, i) => `p${i}`), getBalancedGroupCount(9, 0)).map((g) => g.length)).toEqual([3, 3, 3]);
    const eight = distributeIntoGroups(Array.from({ length: 8 }, (_, i) => `p${i}`), getBalancedGroupCount(8, 0));
    expect(eight.map((g) => g.length)).toEqual([4, 4]);
  });

  it('a group of 4 plays 2 matches per round in a deterministic order (createdAt strictly increases)', () => {
    const ms = generateRoundRobinMatches('t', 'g', ['a', 'b', 'c', 'd']);
    expect(ms.map((m) => m.round)).toEqual([1, 1, 2, 2, 3, 3]);
    const times = ms.map((m) => m.createdAt);
    expect([...times].sort()).toEqual(times);
    expect(new Set(times).size).toBe(6);
  });

  it('groups of 5 and 6 use the minimum number of rounds and nobody plays twice in a round', () => {
    for (const [n, rounds] of [[5, 5], [6, 5], [7, 7], [8, 7]] as const) {
      const ids = Array.from({ length: n }, (_, i) => `p${i}`);
      const ms = generateRoundRobinMatches('t', 'g', ids);
      expect(ms).toHaveLength((n * (n - 1)) / 2);
      expect(Math.max(...ms.map((m) => m.round!))).toBe(rounds);
      const pairs = new Set(ms.map((m) => [m.pair1Id, m.pair2Id].sort().join('|')));
      expect(pairs.size).toBe(ms.length);
      for (let r = 1; r <= rounds; r++) {
        const playing = ms.filter((m) => m.round === r).flatMap((m) => [m.pair1Id, m.pair2Id]);
        expect(new Set(playing).size).toBe(playing.length);
      }
    }
  });
});

describe('standings from real group results (best of 3 to 15)', () => {
  const ids = ['a', 'b', 'c'];
  const gen = () => generateRoundRobinMatches('t', 'g', ids);

  it('1-1 then a full third set to 15: sets 2-1 and all three sets count for points', () => {
    const ms = gen();
    const ab = between(ms, 'a', 'b');
    const a1 = ab.pair1Id === 'a';
    const played = play(ab, a1
      ? [set(15, 10), set(12, 15), set(15, 13)]
      : [set(10, 15), set(15, 12), set(13, 15)]);
    expect(played.score.setsWonByPair1 + played.score.setsWonByPair2).toBe(3);
    const st = calculateGroupStandings(ids, [played], names(ids), 2);
    const a = st.find((r) => r.pairId === 'a')!;
    const b = st.find((r) => r.pairId === 'b')!;
    expect([a.wins, a.losses, a.setsWon, a.setsLost, a.pointsFor, a.pointsAgainst]).toEqual([1, 0, 2, 1, 42, 38]);
    expect([b.wins, b.losses, b.setsWon, b.setsLost, b.pointsFor, b.pointsAgainst]).toEqual([0, 1, 1, 2, 38, 42]);
    expect(a.draws).toBe(0);
  });

  it('2-0 with an empty or a stray third set: 2-0, only the two played sets count', () => {
    const ms = gen();
    const ab = between(ms, 'a', 'b');
    const a1 = ab.pair1Id === 'a';
    const two = a1 ? [set(15, 10), set(15, 12)] : [set(10, 15), set(12, 15)];
    const stray = a1 ? set(3, 5) : set(5, 3);
    for (const third of [EMPTY, stray]) {
      const played = play(ab, [...two, third]);
      const st = calculateGroupStandings(ids, [played], names(ids), 2);
      const a = st.find((r) => r.pairId === 'a')!;
      const b = st.find((r) => r.pairId === 'b')!;
      expect([a.setsWon, a.setsLost, a.pointsFor, a.pointsAgainst]).toEqual([2, 0, 30, 22]);
      expect([b.setsWon, b.setsLost, b.pointsFor, b.pointsAgainst]).toEqual([0, 2, 22, 30]);
      expect(a.wins).toBe(1);
    }
  });

  it('a score stored by the old kill-game engine (1-1 then 3-point third set) is trusted as stored', () => {
    // 15-8, 9-15, 3-1 recorded as 2-1 with 27-24 points: standings never re-derive it, so matches
    // saved before the scoring fix keep their stored totals until the score is re-saved.
    const ms = gen();
    const ab = between(ms, 'a', 'b');
    const a1 = ab.pair1Id === 'a';
    const stored: Match = {
      ...ab, status: 'completed',
      score: {
        sets: [], setsWonByPair1: a1 ? 2 : 1, setsWonByPair2: a1 ? 1 : 2,
        totalPointsPair1: a1 ? 27 : 24, totalPointsPair2: a1 ? 24 : 27, winnerId: 'a', isComplete: true,
      },
    };
    const a = calculateGroupStandings(ids, [stored], names(ids), 2).find((r) => r.pairId === 'a')!;
    expect([a.wins, a.setsWon, a.setsLost, a.pointsFor, a.pointsAgainst]).toEqual([1, 2, 1, 27, 24]);
  });

  it('three-way cycle with identical scores is flagged unresolved and straddles the main cut', () => {
    const ms = gen();
    const results = [straight(between(ms, 'a', 'b'), 'a'), straight(between(ms, 'b', 'c'), 'b'), straight(between(ms, 'a', 'c'), 'c')];
    const st = calculateGroupStandings(ids, results, names(ids), 2);
    expect(st.every((r) => r.wins === 1 && r.tieUnresolved && r.tiedWithRank === 1)).toBe(true);
    expect(st.map((r) => r.teamName)).toEqual(['A', 'B', 'C']); // display order only
    const ties = getCutLineTies(new Map([['A', st]]), 2, 4);
    expect(ties).toEqual([{ groupName: 'A', rank: 1, teamNames: ['A', 'B', 'C'], cut: 'main' }]);
  });

  it('three-way cycle is separated by set difference, then point difference', () => {
    const ms = gen();
    // a beats b 2-0, b beats c 2-1, c beats a 2-0: sets a 2-2, b 2-3, c 3-2
    const ab = straight(between(ms, 'a', 'b'), 'a');
    const bcRaw = between(ms, 'b', 'c');
    const bc = play(bcRaw, bcRaw.pair1Id === 'b' ? [set(15, 9), set(10, 15), set(15, 9)] : [set(9, 15), set(15, 10), set(9, 15)]);
    const ca = straight(between(ms, 'a', 'c'), 'c');
    const st = calculateGroupStandings(ids, [ab, bc, ca], names(ids), 2);
    expect(st.map((r) => r.pairId)).toEqual(['c', 'a', 'b']);
    expect(st.every((r) => !r.tieUnresolved)).toBe(true);
  });

  it('partially played group: no crash, wins decide, nothing flagged tied just because nobody has played', () => {
    const st = calculateGroupStandings(ids, gen(), names(ids), 2);
    expect(st).toHaveLength(3);
    expect(st.every((r) => r.played === 0)).toBe(true);
    const half = calculateGroupStandings(ids, [straight(between(gen(), 'a', 'b'), 'b')], names(ids), 2);
    expect(half[0].pairId).toBe('b');
  });

  it('empty group (no teams) and single-team group are fine', () => {
    expect(calculateGroupStandings([], [], new Map(), 2)).toEqual([]);
    expect(calculateGroupStandings(['a'], [], names(['a']), 2)).toHaveLength(1);
  });
});

describe('qualification and the lower tier for the real event shapes', () => {
  /** n groups of 3 (G1..Gn), every match played, within a group team 1 beats 2 beats 3. Optionally team 3 of `withdrawnGroup` has withdrawn before play. */
  function world(groupCount: number, withdrawnGroup?: number) {
    const groups: Group[] = [];
    const matches: Match[] = [];
    const standings = new Map<string, RankedGroupStanding[]>();
    const withdrawn = new Set<string>();
    for (let g = 1; g <= groupCount; g++) {
      const t = [1, 2, 3].map((n) => `G${g}T${n}`);
      const ms = generateRoundRobinMatches('t', `g${g}`, t);
      const done = ms.map((m) => {
        const winner = [m.pair1Id, m.pair2Id].sort()[0];
        if (g === withdrawnGroup && (m.pair1Id === t[2] || m.pair2Id === t[2])) {
          withdrawn.add(t[2]);
          return walkover(m, m.pair1Id === t[2] ? m.pair2Id : m.pair1Id);
        }
        return straight(m, winner);
      });
      groups.push({ id: `g${g}`, tournamentId: 't', name: `G${g}`, pairIds: t, matchIds: ms.map((m) => m.id), createdAt: 'x' });
      matches.push(...done);
      standings.set(`G${g}`, calculateGroupStandings(t, done, names(t), 2));
    }
    return { groups, matches, standings, withdrawn, groupNames: groups.map((g) => g.name) };
  }

  it('Men: 6 groups of 3, top 2 go to the main knockout and every 3rd place to the lower tier', () => {
    const w = world(6);
    const badges = getQualificationBadges(tournament(), w.standings, w.groupNames, 2);
    const by = (status: string) => [...badges.values()].filter((b) => b.status === status).length;
    expect(by('main')).toBe(12);
    expect(by('plate')).toBe(6);
    expect(by('eliminated')).toBe(0);
    [1, 2, 3, 4, 5, 6].forEach((g) => {
      expect(badges.get(`G${g}T1`)?.status).toBe('main');
      expect(badges.get(`G${g}T2`)?.status).toBe('main');
      expect(badges.get(`G${g}T3`)).toEqual({ status: 'plate', label: 'Plate bracket' });
    });
  });

  it('Men: the generated knockout has 12 main teams and a 6-team lower-tier bracket', () => {
    const w = world(6);
    const stage = generateKnockoutStage('t', w.standings, w.groupNames, true, 2, {
      plate: { enabled: true, maxRank: 4, thirdPlacePlayoff: true },
    });
    const teams = (ms: Match[]) => new Set(ms.flatMap((m) => [m.pair1Id, m.pair2Id]).filter(Boolean));
    expect(teams(stage.matches).size).toBe(12);
    expect(teams(stage.plateMatches).size).toBe(6);
    expect([...teams(stage.plateMatches)].every((id) => id.endsWith('T3'))).toBe(true);
  });

  it('Mixed: a group with a withdrawn team has 2 real teams and both advance; nobody from it goes to the lower tier', () => {
    const w = world(3, 3);
    expect(w.withdrawn).toEqual(new Set(['G3T3']));
    const cleaned = new Map([...w.standings].map(([name, rows]) => [name, removeWithdrawnFromStandings(rows, w.withdrawn, 2)]));
    expect(cleaned.get('G3')!.map((r) => [r.pairId, r.rank, r.qualified])).toEqual([['G3T1', 1, true], ['G3T2', 2, true]]);

    const badges = getQualificationBadges(tournament(), cleaned, w.groupNames, 2);
    expect(badges.get('G3T1')?.status).toBe('main');
    expect(badges.get('G3T2')?.status).toBe('main');
    expect(badges.has('G3T3')).toBe(false);
    // 6 main teams; the lower tier is the 3rd of groups 1 and 2 (still 2 teams, so it is viable)
    expect([...badges.values()].filter((b) => b.status === 'main')).toHaveLength(6);
    expect(badges.get('G1T3')?.status).toBe('plate');
    expect(badges.get('G2T3')?.status).toBe('plate');
    // also when the page hands the raw standings plus the withdrawn id (same answer)
    const viaExclude = getQualificationBadges(tournament(), w.standings, w.groupNames, 2, { excludePairIds: w.withdrawn });
    expect(viaExclude.get('G3T2')?.status).toBe('main');
    expect(viaExclude.get('G1T3')?.status).toBe('plate');

    const stage = generateKnockoutStage('t', cleaned, w.groupNames, true, 2, { plate: { enabled: true, maxRank: 4, thirdPlacePlayoff: false } });
    expect(new Set(stage.matches.flatMap((m) => [m.pair1Id, m.pair2Id]).filter(Boolean)).size).toBe(6);
    expect(new Set(stage.plateMatches.flatMap((m) => [m.pair1Id, m.pair2Id]).filter(Boolean))).toEqual(new Set(['G1T3', 'G2T3']));
  });

  it('the walkovers keep both real teams level, so the real match decides the group', () => {
    const w = world(1, 1);
    const [first, second] = w.standings.get('G1')!;
    expect([first.pairId, second.pairId]).toEqual(['G1T1', 'G1T2']);
    expect(first.wins).toBe(2);
    expect(second.wins).toBe(1);
  });

  it('qualified-team count and "group stage done" leave withdrawn teams out', () => {
    const w = world(3, 3);
    const progress = getGroupStageProgress(w.groups, w.matches, 2, undefined, w.withdrawn);
    expect(progress.done).toBe(true);
    expect(progress.completedMatches).toBe(9);
    expect(progress.qualifiedPairCount).toBe(6);
    // two real teams withdrawn from a group leave one: only 1 can advance from it
    const two = getGroupStageProgress(w.groups, w.matches, 2, undefined, new Set(['G3T2', 'G3T3']));
    expect(two.qualifiedPairCount).toBe(5);
    const target = getGroupStageProgress(w.groups, w.matches, 2, 8, w.withdrawn);
    expect(target.qualifiedPairCount).toBe(8);
    expect(getGroupStageProgress(w.groups, w.matches, 2, 12, w.withdrawn).qualifiedPairCount).toBe(8);
  });

  it('a group in progress does not count as done, even when the withdrawn team\'s matches are walkovers', () => {
    const w = world(3, 3);
    const open = w.matches.map((m, i) => (i === 0 ? { ...m, status: 'scheduled' as const } : m));
    expect(getGroupStageProgress(w.groups, open, 2, undefined, w.withdrawn).done).toBe(false);
  });

  it('wildcards compare across groups of different real sizes and never end up in the lower tier', () => {
    const w = world(3, 3);
    const cleaned = new Map([...w.standings].map(([name, rows]) => [name, removeWithdrawnFromStandings(rows, w.withdrawn, 2)]));
    const marked = markWildcardQualification(cleaned, w.groupNames, 2, { wildcardAdvancers: 1 });
    const wildcard = [...marked.values()].flat().filter((r) => r.qualified && r.rank > 2);
    expect(wildcard).toHaveLength(1);
    const badges = getQualificationBadges(tournament(), cleaned, w.groupNames, 2, { wildcardAdvancers: 1 });
    expect(badges.get(wildcard[0].pairId)?.status).toBe('main');
    // one 3rd place left over: a lower tier needs 2+ teams, so it is not promised
    expect([...badges.values()].filter((b) => b.status === 'plate')).toHaveLength(0);
    expect([...badges.values()].filter((b) => b.status === 'eliminated')).toHaveLength(1);
  });
  it('groups of 4, 3 and 2: 4th place also goes to the lower tier (plateMaxRank 4), a 2-team group sends both teams to the main knockout', () => {
    const sizes = [4, 3, 2];
    const standings = new Map<string, RankedGroupStanding[]>();
    sizes.forEach((n, gi) => {
      const t = Array.from({ length: n }, (_, i) => `S${gi + 1}T${i + 1}`);
      const done = generateRoundRobinMatches('t', `s${gi}`, t).map((m) => straight(m, [m.pair1Id, m.pair2Id].sort()[0]));
      standings.set(`S${gi + 1}`, calculateGroupStandings(t, done, names(t), 2));
    });
    const groupNames = ['S1', 'S2', 'S3'];
    const badges = getQualificationBadges(tournament(4), standings, groupNames, 2);
    expect(['S1T1', 'S1T2', 'S2T1', 'S2T2', 'S3T1', 'S3T2'].map((id) => badges.get(id)?.status)).toEqual(Array(6).fill('main'));
    expect(['S1T3', 'S1T4', 'S2T3'].map((id) => badges.get(id)?.status)).toEqual(Array(3).fill('plate'));
    // plateMaxRank 3: 4th place is out
    expect(getQualificationBadges(tournament(3), standings, groupNames, 2).get('S1T4')?.status).toBe('eliminated');
    const stage = generateKnockoutStage('t', standings, groupNames, true, 2, { plate: { enabled: true, maxRank: 4, thirdPlacePlayoff: false } });
    expect(new Set(stage.plateMatches.flatMap((m) => [m.pair1Id, m.pair2Id]).filter(Boolean))).toEqual(new Set(['S1T3', 'S1T4', 'S2T3']));
  });
});
