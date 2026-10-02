import { describe, expect, it } from 'vitest';
import type { Group, Match, Pair, Tournament } from '../../types';
import { canMovePair, movePairPatch } from '../pairMove';

function t(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

function pair(overrides: Partial<Pair> = {}): Pair {
  return {
    id: 'p1', teamName: 'Alice / Bob', tournamentId: 'a', isActive: true, createdAt: '',
    player1: { id: 'x', name: 'Alice', phone: '+46701234567', email: 'alice@example.com' },
    player2: { id: 'y', name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
    ...overrides,
  };
}

const source = t({ id: 'a', parentTournamentId: 'root', categoryLabel: 'Category A' });
const destination = t({ id: 'b', parentTournamentId: 'root', categoryLabel: 'Category B', status: 'setup' });
const base = { pair: pair(), source, destination, groups: {} as Record<string, Group>, matches: {} as Record<string, Match>, pairs: { p1: pair() } as Record<string, Pair> };

describe('canMovePair', () => {
  it('allows a move between two categories in setup/registration with no matches or groups', () => {
    expect(canMovePair(base)).toEqual({ ok: true });
  });

  it.each([
    ['same category', { destination: source }, 'already in this category'],
    ['another event', { destination: t({ id: 'b', parentTournamentId: 'other' }) }, 'same event'],
    ['missing destination', { destination: undefined }, 'no longer exists'],
    ['source already started', { source: t({ id: 'a', parentTournamentId: 'root', categoryLabel: 'Category A', status: 'group_stage' }) }, 'Category A has already started'],
    ['destination already started', { destination: t({ id: 'b', parentTournamentId: 'root', categoryLabel: 'Category B', status: 'knockout' }) }, 'Category B has already started'],
  ])('blocks when %s', (_name, patch, reason) => {
    const check = canMovePair({ ...base, ...patch } as typeof base);
    expect(check.ok).toBe(false);
    expect(check.ok ? '' : check.reason).toContain(reason);
  });

  it('blocks once the team is in a group or a match', () => {
    const group = { id: 'g', tournamentId: 'a', name: 'A', pairIds: ['p1', 'p9'], matchIds: [], createdAt: '' } as Group;
    const inGroup = canMovePair({ ...base, groups: { g: group } });
    expect(inGroup.ok).toBe(false);
    expect(inGroup.ok ? '' : inGroup.reason).toContain('groups or matches');

    const match = { id: 'm', tournamentId: 'a', pair1Id: 'p9', pair2Id: 'p1' } as Match;
    expect(canMovePair({ ...base, matches: { m: match } }).ok).toBe(false);
  });

  it('rejects a destination that already has the same players, team name or a shared contact', () => {
    const dest = (overrides: Partial<Pair>) => ({
      ...base,
      pairs: { ...base.pairs, q: pair({ id: 'q', tournamentId: 'b', teamName: 'Other', player1: { id: 'c', name: 'Cy' }, player2: { id: 'd', name: 'Di' }, ...overrides }) },
    });
    expect(canMovePair(dest({ player1: { id: 'c', name: 'alice' } })).ok).toBe(false);
    expect(canMovePair(dest({ player2: { id: 'd', name: ' BOB ' } })).ok).toBe(false);
    expect(canMovePair(dest({ teamName: 'alice / bob' })).ok).toBe(false);
    const contact = canMovePair(dest({ player1: { id: 'c', name: 'Cy', email: 'ALICE@example.com' } }));
    expect(contact.ok).toBe(false);
    expect(contact.ok ? '' : contact.reason).toContain('contact detail');
    // Unrelated team there: fine. Inactive duplicates are ignored.
    expect(canMovePair(dest({})).ok).toBe(true);
    expect(canMovePair(dest({ isActive: false, teamName: 'alice / bob' })).ok).toBe(true);
  });
});

describe('movePairPatch', () => {
  it('changes the category, clears seeding and remembers the original category once', () => {
    expect(movePairPatch(pair({ seeding: 3 }), destination)).toEqual({ tournamentId: 'b', seeding: undefined, requestedCategoryId: 'a' });
    expect(movePairPatch(pair({ requestedCategoryId: 'orig' }), destination).requestedCategoryId).toBe('orig');
  });
});
