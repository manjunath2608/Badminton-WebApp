import { describe, expect, it } from 'vitest';
import type { Group, Match, Pair, Tournament } from '../../types';
import { buildLiveDraw, hasLiveDraw } from '../liveKnockout';
import { getTournamentPlacementSummary } from '../tournamentPlacements';
import { deriveTournamentStatus } from '../tournamentProgress';
import { buildMatchCommand } from '../../services/matchCommands';

const t: Tournament = {
  id: 'club', name: 'Club', date: '', venue: '', numberOfCourts: 4, status: 'group_stage', format: 'pool_to_bracket',
  settings: { pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true, pointsPerSet: 21, numberOfSets: 1, deuceRule: 'no_deuce' },
  createdAt: '', updatedAt: '',
};
const groups: Group[] = ['A', 'B', 'C', 'D'].map(id => ({
  id, tournamentId: t.id, name: id, pairIds: [id + '1', id + '2'], matchIds: [id + '-m'], createdAt: '',
}));
const pairs: Pair[] = groups.flatMap(g => g.pairIds.map(id => ({
  id, tournamentId: t.id, teamName: id, player1: { id: id + '1', name: id }, player2: { id: id + '2', name: id }, isActive: true, createdAt: '',
})));
const empty = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
function games(done: string[]): Match[] {
  return groups.map(g => ({
    id: g.matchIds[0], groupId: g.id, tournamentId: t.id, pair1Id: g.pairIds[0], pair2Id: g.pairIds[1],
    stage: 'group', status: done.includes(g.id) ? 'completed' : 'scheduled', createdAt: '',
    score: done.includes(g.id) ? { ...empty, winnerId: g.pairIds[0], setsWonByPair1: 1, totalPointsPair1: 21, isComplete: true } : empty,
  }));
}
describe('live knockout draw', () => {
  it('reveals only settled crossovers, and carries their scores into both placement paths', () => {
    const ms = games(['A', 'C']);
    const d = buildLiveDraw(t, groups, ms, pairs);
    expect(d.fixtures.filter(f => f.ready).map(f => f.sides)).toEqual([['A1', 'C1']]);
    const semi = d.fixtures.find(f => f.ready)!;
    const played: Match = { ...semi.match, earlyGroupIds: semi.groupIds, status: 'completed', courtId: 'court1',
      score: { ...empty, winnerId: 'C1', isComplete: true } };
    expect(deriveTournamentStatus(t, groups, [...ms, played], pairs)).toBe('group_stage');
    const full = buildLiveDraw(t, groups, [...games(['A', 'B', 'C', 'D']), played], pairs);
    expect(full.conflict).toBe(false);
    expect(full.fixtures.find(f => f.match.id === played.id)?.match).toBe(played);
    expect(full.bracket?.slots.find(s => s.stage === 'final')?.pair1Id).toBe('C1');
    expect(full.bracket?.slots.find(s => s.stage === 'third_place')?.pair1Id).toBe('A1');
    expect(buildLiveDraw(t, groups, [...games(['A', 'C']).map(m => m.groupId === 'C' ? { ...m, score: { ...m.score, winnerId: 'C2' } } : m), played], pairs).conflict).toBe(true);
    const context = { matches: Object.fromEntries([...ms, played].map(m => [m.id, m])), courts: {}, now: 'now', createEventId: () => 'event' };
    expect(buildMatchCommand(context, { type: 'complete', matchId: 'A-m', score: empty }).ok).toBe(false);
    expect(buildMatchCommand(context, { type: 'start', matchId: 'B-m' }).ok).toBe(true);
  });
  it('allows a group correction after abandoning early score entry and recalculates both opponents', () => {
    const ms = games(['A', 'C']);
    const semi = buildLiveDraw(t, groups, ms, pairs).fixtures.find(f => f.ready)!;
    const abandoned = { ...semi.match, earlyGroupIds: semi.groupIds };
    const context = { matches: Object.fromEntries([...ms, abandoned].map(m => [m.id, m])), courts: {}, now: 'now', createEventId: () => 'edit' };
    const correction = buildMatchCommand(context, { type: 'complete', matchId: 'A-m', score: { ...ms[0].score, winnerId: 'A2' } });
    expect(correction.ok).toBe(true);
    if (!correction.ok) return;
    const revised = buildLiveDraw(t, groups, Object.values({ ...context.matches, ...correction.patch.matches }), pairs);
    expect(revised.conflict).toBe(false);
    expect(revised.fixtures.find(f => f.match.id === semi.match.id)?.sides).toEqual(['A2', 'C1']);
  });

  it('waits for every group opponent even if an incomplete fixture index has finished syncing', () => {
    const gs = groups.map(g => g.id === 'A' ? { ...g, pairIds: [...g.pairIds, 'A3'] } : g);
    const draw = buildLiveDraw(t, gs, games(['A', 'B', 'C', 'D']), [...pairs, { ...pairs[0], id: 'A3' }]);
    expect(draw.allDone).toBe(false);
    expect(draw.fixtures.some(f => f.ready && f.groupIds.includes('A'))).toBe(false);
  });

  it('uses the standard Super 8 crossover and holds performance seeds, wildcards, ties and missing fixtures', () => {
    const ms = games(['A', 'D']);
    const eight = buildLiveDraw({ ...t, settings: { ...t.settings, pairsAdvancingPerGroup: 2 } }, groups, ms, pairs);
    expect(eight.fixtures.filter(f => f.ready).map(f => f.sides)).toEqual([['A1', 'D2'], ['A2', 'D1']]);
    const wildcard = buildLiveDraw({ ...t, settings: { ...t.settings, wildcardAdvancers: 1 } }, groups, ms, pairs);
    expect(wildcard.fixtures.some(f => f.ready)).toBe(false);
    const ties = games(['A', 'C']).map(m => m.groupId === 'C' ? { ...m, score: empty } : m);
    expect(buildLiveDraw(t, groups, ties, pairs).fixtures.some(f => f.ready)).toBe(false);
    expect(buildLiveDraw(t, groups, games(['A', 'C']).filter(m => m.groupId !== 'C'), pairs).fixtures.some(f => f.ready)).toBe(false);
    expect(hasLiveDraw({ ...t, format: 'round_robin' }, groups, ms)).toBe(false);
    expect(hasLiveDraw({ ...t, format: 'single_elimination' }, groups, ms)).toBe(false);
  });
  it('reuses final-pool results across reloads without awarding a partial podium', () => {
    const pool = { ...t, numberOfCourts: 3 };
    const gs = groups.slice(0, 3);
    const ms = games(['A', 'B']).slice(0, 3);
    const d = buildLiveDraw(pool, gs, ms, pairs);
    const ok = d.fixtures.filter(f => f.ready);
    expect(ok.map(f => f.sides)).toEqual([['A1', 'B1']]);
    const m: Match = { ...ok[0].match, earlyGroupIds: ok[0].groupIds, status: 'forfeit', score: { ...empty, winnerId: 'B1', isComplete: true } };
    expect(getTournamentPlacementSummary(pool, [...ms, m], new Map()).complete).toBe(false);
    const full = buildLiveDraw(pool, gs, [...games(['A', 'B', 'C']).slice(0, 3), m], pairs);
    expect(full.conflict).toBe(false);
    expect(full.fixtures).toHaveLength(3);
    const official = { ...pool, finalPoolMatchIds: full.fixtures.map(f => f.match.id) };
    expect(hasLiveDraw(official, gs, [...ms, m])).toBe(false);
    expect(getTournamentPlacementSummary(official, [m], new Map()).complete).toBe(false);
    const scored = full.fixtures.map(f => ({ ...f.match, status: 'completed' as const }));
    expect(getTournamentPlacementSummary(official, scored, new Map()).complete).toBe(true);
    expect(full.fixtures.filter(f => f.match.id === m.id).map(f => f.match)).toEqual([m]);
  });
});
