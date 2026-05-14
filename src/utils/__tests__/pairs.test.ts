import { describe, expect, it } from 'vitest';
import type { Pair } from '../../types';
import {
  comparePairsForRegistration,
  getActivePairsForTournament,
  hasDuplicatePlayerInPairs,
  normalizePlayerName,
} from '../pairs';

function pair(overrides: Partial<Pair>): Pair {
  return {
    id: overrides.id || 'pair-id',
    teamName: overrides.teamName || 'Team',
    player1: { id: 'p1', name: 'Player One' },
    player2: { id: 'p2', name: 'Player Two' },
    tournamentId: overrides.tournamentId || 't1',
    isActive: overrides.isActive ?? true,
    createdAt: overrides.createdAt || '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

describe('pair utilities', () => {
  it('sorts seeded pairs before unseeded pairs with deterministic fallbacks', () => {
    const pairs = [
      pair({ id: 'unseeded-late', teamName: 'Zed', createdAt: '2026-01-03T00:00:00.000Z' }),
      pair({ id: 'seed-two', teamName: 'Beta', seeding: 2, createdAt: '2026-01-02T00:00:00.000Z' }),
      pair({ id: 'seed-one', teamName: 'Alpha', seeding: 1, createdAt: '2026-01-02T00:00:00.000Z' }),
      pair({ id: 'unseeded-early', teamName: 'Abe', createdAt: '2026-01-01T00:00:00.000Z' }),
    ];

    expect([...pairs].sort(comparePairsForRegistration).map((p) => p.id)).toEqual([
      'seed-one',
      'seed-two',
      'unseeded-early',
      'unseeded-late',
    ]);
  });

  it('filters active pairs by tournament before sorting', () => {
    const pairs = {
      active: pair({ id: 'active', tournamentId: 't1', seeding: 2 }),
      otherTournament: pair({ id: 'otherTournament', tournamentId: 't2', seeding: 1 }),
      inactive: pair({ id: 'inactive', tournamentId: 't1', isActive: false, seeding: 1 }),
    };

    expect(getActivePairsForTournament(pairs, 't1').map((p) => p.id)).toEqual(['active']);
  });

  it('normalizes player names for duplicate checks', () => {
    expect(normalizePlayerName('  Ada   Lovelace ')).toBe('ada lovelace');
  });

  it('detects duplicate player entries across registered pairs', () => {
    const pairs = [
      pair({ id: 'p1', player1: { id: 'a', name: 'Ada Lovelace' }, player2: { id: 'b', name: 'Grace Hopper' } }),
      pair({ id: 'p2', player1: { id: 'c', name: 'Alan Turing' }, player2: { id: 'd', name: 'Katherine Johnson' } }),
    ];

    expect(hasDuplicatePlayerInPairs(pairs, 'ada   lovelace')).toBe(true);
    expect(hasDuplicatePlayerInPairs(pairs, 'Ada Lovelace', 'p1')).toBe(false);
    expect(hasDuplicatePlayerInPairs(pairs, 'New Player')).toBe(false);
  });
});
