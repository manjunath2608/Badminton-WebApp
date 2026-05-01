import type { Pair } from '../types';

const UNSEEDED_SORT_VALUE = Number.MAX_SAFE_INTEGER;

export function comparePairsForRegistration(a: Pair, b: Pair) {
  return (
    (a.seeding ?? UNSEEDED_SORT_VALUE) - (b.seeding ?? UNSEEDED_SORT_VALUE)
    || a.createdAt.localeCompare(b.createdAt)
    || a.teamName.localeCompare(b.teamName)
    || a.id.localeCompare(b.id)
  );
}

export function getActivePairsForTournament(pairs: Record<string, Pair>, tournamentId: string) {
  return Object.values(pairs)
    .filter((pair) => pair.tournamentId === tournamentId && pair.isActive)
    .sort(comparePairsForRegistration);
}
