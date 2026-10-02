import type { Group, Match, Pair, Tournament } from '../types';
import { hasDuplicatePlayerInPairs } from './pairs';
import { pairContacts, sharedContact } from './registrationContacts';
import { isRegistrationStatus } from './registrationWindow';
import { tournamentCategoryLabel } from './registrationCategories';

export type MoveCheck = { ok: true } | { ok: false; reason: string };

export interface MovePairInput {
  pair: Pair;
  source: Tournament | undefined;
  destination: Tournament | undefined;
  groups: Record<string, Group>;
  matches: Record<string, Match>;
  /** Every pair in the store (inactive ones are ignored). */
  pairs: Record<string, Pair>;
}

/** Whether a team is already part of generated groups or matches. */
export function pairHasCompetitionData(
  pairId: string,
  groups: Record<string, Group>,
  matches: Record<string, Match>
): boolean {
  return Object.values(groups).some((group) => group.pairIds.includes(pairId))
    || Object.values(matches).some((match) => match.pair1Id === pairId || match.pair2Id === pairId);
}

/**
 * Guard for "Move to category": same event, both categories still in setup/registration, the
 * team has no groups or matches yet, and the destination has no clashing team.
 */
export function canMovePair({ pair, source, destination, groups, matches, pairs }: MovePairInput): MoveCheck {
  if (!source || !destination) return { ok: false, reason: 'That category no longer exists.' };
  if (source.id === destination.id) return { ok: false, reason: 'The team is already in this category.' };
  if (!source.parentTournamentId || source.parentTournamentId !== destination.parentTournamentId) {
    return { ok: false, reason: 'Teams can only move between categories of the same event.' };
  }
  if (!isRegistrationStatus(source.status)) {
    return { ok: false, reason: `${tournamentCategoryLabel(source)} has already started, so its teams can no longer be moved.` };
  }
  if (!isRegistrationStatus(destination.status)) {
    return { ok: false, reason: `${tournamentCategoryLabel(destination)} has already started and cannot take new teams.` };
  }
  if (pairHasCompetitionData(pair.id, groups, matches)) {
    return { ok: false, reason: 'This team is already in generated groups or matches, so it cannot change category.' };
  }

  const destinationPairs = Object.values(pairs)
    .filter((candidate) => candidate.tournamentId === destination.id && candidate.isActive !== false && candidate.id !== pair.id);
  const label = tournamentCategoryLabel(destination);
  if (destinationPairs.some((candidate) => candidate.teamName.toLowerCase() === pair.teamName.toLowerCase())) {
    return { ok: false, reason: `${label} already has a team called "${pair.teamName}".` };
  }
  if (hasDuplicatePlayerInPairs(destinationPairs, pair.player1.name) || hasDuplicatePlayerInPairs(destinationPairs, pair.player2.name)) {
    return { ok: false, reason: `One of these players is already registered in ${label}.` };
  }
  const contacts = pairContacts(pair);
  for (const candidate of destinationPairs) {
    if (sharedContact(contacts, pairContacts(candidate))) {
      return { ok: false, reason: `A contact detail of this team already belongs to "${candidate.teamName}" in ${label}.` };
    }
  }
  return { ok: true };
}

/** Field changes applied by a move (the pair keeps its id, players and payment). */
export function movePairPatch(pair: Pair, destination: Tournament): Partial<Pair> {
  return {
    tournamentId: destination.id,
    // Seeding is category-relative; the original category is kept for audit.
    seeding: undefined,
    requestedCategoryId: pair.requestedCategoryId ?? pair.tournamentId,
  };
}
