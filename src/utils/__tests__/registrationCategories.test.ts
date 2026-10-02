import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../types';
import {
  getOpenRegistrationCategories,
  getRegistrationCategories,
  isCategoryOpenForRegistration,
  tournamentCategoryLabel,
} from '../registrationCategories';

function t(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

const NOW = Date.parse('2026-03-29T08:00:00.000Z');

function event(rootOverrides: Partial<Tournament> = {}, childOverrides: Record<string, Partial<Tournament>> = {}) {
  const tournaments: Record<string, Tournament> = {
    root: t({
      id: 'root', name: 'Spring Cup', tournyStyleEnabled: true,
      tournyStyleCategories: [
        { id: 'c-md', name: "Men's Doubles - Intermediate", isActive: true },
        { id: 'c-wd', name: "Women's Doubles - Beginner", isActive: true },
        { id: 'c-off', name: 'Retired', isActive: false },
      ],
      childTournamentIds: ['md', 'wd', 'off'],
      ...rootOverrides,
    }),
    md: t({ id: 'md', parentTournamentId: 'root', categoryId: 'c-md', categoryLabel: "Men's Doubles - Intermediate", status: 'setup', ...childOverrides.md }),
    wd: t({ id: 'wd', parentTournamentId: 'root', categoryId: 'c-wd', categoryLabel: "Women's Doubles - Beginner", ...childOverrides.wd }),
    off: t({ id: 'off', parentTournamentId: 'root', categoryId: 'c-off', categoryLabel: 'Retired', ...childOverrides.off }),
  };
  return tournaments;
}

describe('registration categories', () => {
  it('lists the categories created in setup with their full names, skipping deactivated ones', () => {
    const tournaments = event();
    const labels = getRegistrationCategories(tournaments.root, tournaments).map(tournamentCategoryLabel);
    expect(labels).toEqual(["Men's Doubles - Intermediate", "Women's Doubles - Beginner"]);
  });

  it('only offers categories currently open (status and window)', () => {
    const tournaments = event({}, { wd: { status: 'group_stage' } });
    expect(getOpenRegistrationCategories(tournaments.root, tournaments, NOW).map((c) => c.id)).toEqual(['md']);

    const closedByDeadline = event({ registrationDeadlineAt: '2026-03-29T08:00:00.000Z' });
    expect(getOpenRegistrationCategories(closedByDeadline.root, closedByDeadline, NOW)).toEqual([]);

    const notYetOpen = event({ registrationOpensAt: '2026-03-30T08:00:00.000Z' });
    expect(isCategoryOpenForRegistration(notYetOpen.md, notYetOpen, NOW)).toBe(false);
  });

  it('a link to a single category offers just that category', () => {
    const tournaments = event();
    expect(getRegistrationCategories(tournaments.wd, tournaments).map((c) => c.id)).toEqual(['wd']);
    expect(getOpenRegistrationCategories(tournaments.wd, tournaments, NOW).map((c) => c.id)).toEqual(['wd']);
  });

  it('a plain event is its own category; a category-style event without active categories has none', () => {
    const plain = { solo: t({ id: 'solo', name: 'Solo Cup' }) };
    expect(getRegistrationCategories(plain.solo, plain).map((c) => c.id)).toEqual(['solo']);
    const empty = { root: t({ id: 'root', tournyStyleEnabled: true }) };
    expect(getRegistrationCategories(empty.root, empty)).toEqual([]);
  });
});
