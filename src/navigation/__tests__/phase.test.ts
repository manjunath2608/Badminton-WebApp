import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { CATEGORY_OVERVIEW_LOCK_REASON, deriveNavContext, phaseOf, resolveDisplayStatus, useDisplayStatusOf, usePhase, useTournamentNavContext } from '../phase';
import { useTournamentStore } from '../../stores/tournamentStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import type { Group, Match, Pair, Tournament, TournamentStatus } from '../../types';

const NOW = '2026-10-01T00:00:00.000Z';

function tournament(id: string, overrides: Partial<Tournament> = {}): Tournament {
  return {
    id, name: id, date: '2026-10-17', venue: 'Hall', numberOfCourts: 2, status: 'setup',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: NOW, updatedAt: NOW, ...overrides,
  } as Tournament;
}
function pair(id: string, tournamentId: string): Pair {
  return { id, teamName: id, tournamentId, isActive: true, createdAt: NOW, player1: { id: `${id}1`, name: `${id} one` }, player2: { id: `${id}2`, name: `${id} two` } };
}
function group(id: string, tournamentId: string): Group {
  return { id, tournamentId, name: id, pairIds: [], matchIds: [], createdAt: NOW };
}
function match(id: string, tournamentId: string, overrides: Partial<Match> = {}): Match {
  return {
    id, tournamentId, groupId: `g-${tournamentId}`, pair1Id: 'a', pair2Id: 'b', status: 'scheduled', stage: 'group',
    score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false },
    createdAt: NOW, ...overrides,
  } as Match;
}

/** A tournament-shaped world: tournaments plus the groups / matches / pairs that decide each one's derived status. */
function world(options: { tournaments: Tournament[]; groups?: Group[]; matches?: Match[]; pairs?: Pair[] }) {
  return {
    tournaments: Object.fromEntries(options.tournaments.map((t) => [t.id, t])),
    groups: options.groups ?? [],
    matches: options.matches ?? [],
    pairs: options.pairs ?? [],
  };
}
function derive(w: ReturnType<typeof world>, id?: string) {
  return deriveNavContext(w.tournaments, w.groups, w.matches, w.pairs, id);
}

const parent = (childIds: string[]) => tournament('parent', { tournyStyleEnabled: true, childTournamentIds: childIds, status: 'registration' });
const child = (id: string, label: string) => tournament(id, { parentTournamentId: 'parent', categoryLabel: label, categoryId: `cat-${id}`, status: 'registration' });

describe('phaseOf', () => {
  it.each<[TournamentStatus, 'prep' | 'play' | 'done']>([
    ['setup', 'prep'],
    ['registration', 'prep'],
    ['group_stage', 'play'],
    ['knockout', 'play'],
    ['completed', 'done'],
  ])('%s -> %s', (status, phase) => {
    expect(phaseOf(status)).toBe(phase);
  });
});

describe('deriveNavContext', () => {
  it('returns an unavailable gate and no phase for an unknown tournament', () => {
    const ctx = derive(world({ tournaments: [] }), 'missing');
    expect(ctx.tournament).toBeUndefined();
    expect(ctx.phase).toBeUndefined();
    expect(ctx.knockoutGate.allowed).toBe(false);
    expect(ctx.lockReason('knockout')).toBeUndefined();
  });

  it('uses the DERIVED status, never the raw tournament.status', () => {
    // raw status says setup, but groups exist => group_stage => play
    const w = world({
      tournaments: [tournament('t1', { status: 'setup' })],
      groups: [group('g-t1', 't1')],
      matches: [match('m1', 't1')],
      pairs: [pair('a', 't1'), pair('b', 't1')],
    });
    const ctx = derive(w, 't1');
    expect(ctx.displayStatus).toBe('group_stage');
    expect(ctx.phase).toBe('play');
  });

  it('is prep for a fresh tournament with no data', () => {
    const ctx = derive(world({ tournaments: [tournament('t1')] }), 't1');
    expect(ctx.displayStatus).toBe('setup');
    expect(ctx.phase).toBe('prep');
  });

  it('locks knockout (with the gate reason) while the group gate is closed and unlocks otherwise', () => {
    const locked = derive(world({
      tournaments: [tournament('t1', { format: 'pool_to_bracket' })],
      groups: [group('g-t1', 't1')],
      matches: [match('m1', 't1')],
      pairs: [pair('a', 't1'), pair('b', 't1')],
    }), 't1');
    expect(locked.knockoutGate.allowed).toBe(false);
    expect(locked.knockoutGate.reason).toBeTruthy();
    expect(locked.lockReason('knockout')).toBe(locked.knockoutGate.reason);
    expect(locked.lockReason('groups')).toBeUndefined();

    const open = derive(world({
      tournaments: [tournament('t1', { format: 'single_elimination' })],
      pairs: [pair('a', 't1'), pair('b', 't1')],
    }), 't1');
    expect(open.knockoutGate.allowed).toBe(true);
    expect(open.lockReason('knockout')).toBeUndefined();
    expect(open.phase).toBe('play');
  });

  describe('Tourny-Style parent', () => {
    const base = (matches: Match[], groups: Group[], pairs: Pair[] = []) => world({
      tournaments: [parent(['c1', 'c2']), child('c1', 'A'), child('c2', 'B')],
      groups, matches, pairs,
    });

    it('is prep while every child is still in setup / registration', () => {
      const ctx = derive(base([], []), 'parent');
      expect(ctx.phase).toBe('prep');
    });

    it('is play when one child is in knockout (the parent has no groups or matches of its own)', () => {
      const w = base(
        [match('k1', 'c1', { stage: 'semifinal', groupId: undefined })],
        [],
        [pair('a', 'c1'), pair('b', 'c1')],
      );
      const ctx = derive(w, 'parent');
      expect(ctx.displayStatus).toBe('knockout');
      expect(ctx.phase).toBe('play');
    });

    it('is play when one child is in group stage and the other is still preparing', () => {
      const w = base([match('m1', 'c2')], [group('g-c2', 'c2')], [pair('a', 'c2'), pair('b', 'c2')]);
      expect(derive(w, 'parent').phase).toBe('play');
    });

    it('the most advanced child decides the displayed status (knockout beats group stage)', () => {
      const w = world({
        tournaments: [parent(['c1', 'c2']), child('c1', 'A'), child('c2', 'B')],
        groups: [group('g-c1', 'c1')],
        matches: [match('m1', 'c1'), match('k1', 'c2', { stage: 'semifinal', groupId: undefined })],
        pairs: [pair('a', 'c1'), pair('b', 'c1'), pair('c', 'c2'), pair('d', 'c2')],
      });
      const ctx = derive(w, 'parent');
      expect(derive(w, 'c1').displayStatus).toBe('group_stage');
      expect(ctx.displayStatus).toBe('knockout');
      expect(ctx.phase).toBe('play');
    });

    it('is only done when every active category has completed', () => {
      // A round-robin category completes as soon as its group matches are done.
      const rr = (id: string, name: string) => ({ ...child(id, name), format: 'round_robin' }) as Tournament;
      const finished = (id: string, group_: string) => ({ ...match(`m-${id}`, id), status: 'completed' as const, groupId: group_ }) as Match;
      const oneDone = world({
        tournaments: [parent(['c1', 'c2']), rr('c1', 'A'), child('c2', 'B')],
        groups: [group('g-c1', 'c1'), group('g-c2', 'c2')],
        matches: [finished('c1', 'g-c1'), match('m-c2', 'c2')],
        pairs: [pair('a', 'c1'), pair('b', 'c1'), pair('c', 'c2'), pair('d', 'c2')],
      });
      expect(derive(oneDone, 'c1').phase).toBe('done');
      expect(derive(oneDone, 'parent').phase).toBe('play');
      const bothDone = world({
        tournaments: [parent(['c1', 'c2']), rr('c1', 'A'), rr('c2', 'B')],
        groups: [group('g-c1', 'c1'), group('g-c2', 'c2')],
        matches: [finished('c1', 'g-c1'), finished('c2', 'g-c2')],
        pairs: [pair('a', 'c1'), pair('b', 'c1'), pair('c', 'c2'), pair('d', 'c2')],
      });
      expect(derive(bothDone, 'parent').phase).toBe('done');
    });

    it('ignores children of categories that were switched off', () => {
      const w = world({
        tournaments: [
          { ...parent(['c1', 'c2']), tournyStyleCategories: [{ id: 'cat-c2', isActive: false }, { id: 'cat-c1', isActive: true }] } as Tournament,
          child('c1', 'A'),
          child('c2', 'B'),
        ],
        groups: [group('g-c2', 'c2')],
        matches: [match('m1', 'c2')],
        pairs: [pair('a', 'c2'), pair('b', 'c2')],
      });
      expect(derive(w, 'parent').phase).toBe('prep');
    });

    it('a child on its own keeps its own phase', () => {
      const w = base([match('m1', 'c2')], [group('g-c2', 'c2')], [pair('a', 'c2'), pair('b', 'c2')]);
      expect(derive(w, 'c1').phase).toBe('prep');
      expect(derive(w, 'c2').phase).toBe('play');
    });

    it('a parent without children behaves like a normal tournament', () => {
      const w = world({ tournaments: [tournament('solo', { tournyStyleEnabled: true, childTournamentIds: [] })] });
      expect(derive(w, 'solo').phase).toBe('prep');
      expect(derive(w, 'solo').isCategoryOverview).toBe(false);
    });

    it('the Overview locks every per-category page and keeps its own pages open', () => {
      const w = base([match('m1', 'c2')], [group('g-c2', 'c2')], [pair('a', 'c2'), pair('b', 'c2')]);
      const ctx = derive(w, 'parent');
      expect(ctx.isCategoryOverview).toBe(true);
      for (const key of ['operations', 'groups', 'knockout', 'courts', 'stats', 'history']) {
        expect(ctx.lockReason(key)).toBe(CATEGORY_OVERVIEW_LOCK_REASON);
      }
      for (const key of ['dashboard', 'registration', 'setup', 'share', 'announcements']) {
        expect(ctx.lockReason(key)).toBeUndefined();
      }
      // a category itself is never an Overview
      expect(derive(w, 'c2').isCategoryOverview).toBe(false);
      expect(derive(w, 'c2').lockReason('groups')).toBeUndefined();
    });
  });
});

describe('hooks', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {} });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    usePairStore.setState({ pairs: {} });
  });

  it('usePhase / useTournamentNavContext read the existing stores', () => {
    useTournamentStore.setState({ tournaments: { t1: tournament('t1', { status: 'registration' }) } });
    useGroupStore.setState({ groups: { 'g-t1': group('g-t1', 't1') } });
    useMatchStore.setState({ matches: { m1: match('m1', 't1') } });
    usePairStore.setState({ pairs: { a: pair('a', 't1'), b: pair('b', 't1') } });

    expect(renderHook(() => usePhase('t1')).result.current).toBe('play');
    const ctx = renderHook(() => useTournamentNavContext('t1')).result.current;
    expect(ctx.tournament?.id).toBe('t1');
    expect(ctx.displayStatus).toBe('group_stage');
    expect(typeof ctx.lockReason).toBe('function');
  });

  it('usePhase is undefined without a tournament', () => {
    expect(renderHook(() => usePhase(undefined)).result.current).toBeUndefined();
    expect(renderHook(() => usePhase('nope')).result.current).toBeUndefined();
  });
});

describe('display status of a Tourny-Style parent', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {} });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    usePairStore.setState({ pairs: {} });
  });

  const finishedCategory = (id: string) => ({
    t: { ...child(id, id), format: 'round_robin' as const },
    g: group(`g-${id}`, id),
    m: match(`m-${id}`, id, { status: 'completed' }),
  });

  it('a parent never reads behind its stored status; other tournaments keep theirs', () => {
    const p = parent(['c1']);
    expect(resolveDisplayStatus(p, 'completed')).toBe('completed');
    expect(resolveDisplayStatus(p, 'knockout')).toBe('knockout');
    expect(resolveDisplayStatus(p, 'setup')).toBe('registration');
    expect(resolveDisplayStatus(p, undefined)).toBe('registration');
    expect(resolveDisplayStatus(tournament('solo', { status: 'registration' }), 'completed')).toBe('registration');
  });

  it('useDisplayStatusOf: a parent whose categories are all finished reads completed, one still playing reads in progress', () => {
    const a = finishedCategory('c1');
    const b = finishedCategory('c2');
    useTournamentStore.setState({ tournaments: { parent: parent(['c1', 'c2']), c1: a.t, c2: b.t } });
    useGroupStore.setState({ groups: { [a.g.id]: a.g, [b.g.id]: b.g } });
    useMatchStore.setState({ matches: { [a.m.id]: a.m, [b.m.id]: { ...b.m, status: 'in_progress' } } });
    usePairStore.setState({ pairs: { a: pair('a', 'c1'), b: pair('b', 'c1'), c: pair('c', 'c2'), d: pair('d', 'c2') } });
    const { result, rerender } = renderHook(() => useDisplayStatusOf());
    expect(result.current(useTournamentStore.getState().tournaments.parent)).toBe('group_stage');
    useMatchStore.setState({ matches: { [a.m.id]: a.m, [b.m.id]: b.m } });
    rerender();
    expect(result.current(useTournamentStore.getState().tournaments.parent)).toBe('completed');
    expect(result.current(useTournamentStore.getState().tournaments.c1)).toBe('registration');
  });
});
