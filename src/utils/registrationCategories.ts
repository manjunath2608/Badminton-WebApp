import type { Tournament } from '../types';
import {
  getRegistrationWindowState,
  isRegistrationStatus,
  resolveRegistrationWindow,
} from './registrationWindow';

/** Name the organizer gave the category when creating it (exactly as shown in setup). */
export function tournamentCategoryLabel(tournament: Tournament): string {
  return tournament.categoryLabel || tournament.name;
}

/**
 * The categories of an event as created in tournament setup: the active child tournaments of
 * the parent. For a link to a single category it is that category; for a plain (non-category)
 * event it is the event itself. A category-style event without active categories has none.
 */
export function getRegistrationCategories(
  root: Tournament | undefined,
  tournaments: Record<string, Tournament>
): Tournament[] {
  if (!root) return [];
  if (root.parentTournamentId) return [root];

  const childIds = new Set([
    ...(root.childTournamentIds || []),
    ...Object.values(tournaments)
      .filter((candidate) => candidate.parentTournamentId === root.id)
      .map((candidate) => candidate.id),
  ]);

  const children = Array.from(childIds)
    .map((id) => tournaments[id])
    .filter((candidate): candidate is Tournament => !!candidate)
    // Skip categories the organizer has since deactivated or removed.
    .filter((candidate) => {
      if (!candidate.categoryId || !root.tournyStyleCategories?.length) return true;
      const category = root.tournyStyleCategories.find((entry) => entry.id === candidate.categoryId);
      return !!category && category.isActive !== false;
    })
    .sort((a, b) => tournamentCategoryLabel(a).localeCompare(tournamentCategoryLabel(b)));

  if (children.length > 0) return children;
  return root.tournyStyleEnabled ? [] : [root];
}

/** True while the category accepts public registrations (status AND registration window). */
export function isCategoryOpenForRegistration(
  category: Tournament,
  tournaments: Record<string, Tournament>,
  now: number
): boolean {
  if (!isRegistrationStatus(category.status)) return false;
  const state = getRegistrationWindowState(
    { status: category.status, ...resolveRegistrationWindow(category, tournaments) },
    now
  );
  return state.phase === 'open';
}

export function getOpenRegistrationCategories(
  root: Tournament | undefined,
  tournaments: Record<string, Tournament>,
  now: number
): Tournament[] {
  return getRegistrationCategories(root, tournaments)
    .filter((category) => isCategoryOpenForRegistration(category, tournaments, now));
}
