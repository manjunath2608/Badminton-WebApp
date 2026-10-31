import type { Announcement, Court, Group, Match, Pair, Tournament } from '../types';
import type { PublicSeekingPartner } from '../types/registrationRequest';
import { sanitizePublicSeekingPartner } from './seekingPartners';

export interface PublicTournamentSnapshot {
  tournaments: Record<string, Tournament>;
  pairs: Record<string, Pair>;
  matches: Record<string, Match>;
  groups: Record<string, Group>;
  courts: Record<string, Court>;
  announcements: Record<string, Announcement>;
  /** Players looking for a partner (consenting, first name only). Absent when unknown to the publisher. */
  seekingPartners?: Record<string, PublicSeekingPartner>;
  updatedAt: string;
}

export interface PublicTournamentSnapshotUpdateInput {
  tournamentIds: Iterable<string>;
  deletedTournamentIds?: Iterable<string>;
  tournaments: Record<string, Tournament>;
  pairs: Record<string, Pair>;
  matches: Record<string, Match>;
  groups: Record<string, Group>;
  courts: Record<string, Court>;
  announcements: Record<string, Announcement>;
  /** Sanitised seeking-partner lists keyed by snapshot id; a missing key means "unknown, leave as published". */
  seekingPartners?: Record<string, PublicSeekingPartner[]>;
  updatedAt?: string;
}

type PublicSnapshotStores = Omit<PublicTournamentSnapshot, 'updatedAt' | 'seekingPartners'>;

function pickDefined<T extends Record<string, unknown>>(value: T): T {
  const result = { ...value };
  Object.keys(result).forEach((key) => {
    if (result[key] === undefined) {
      delete result[key];
    }
  });
  return result;
}

function collectTournamentIds(tournamentId: string, tournaments: Record<string, Tournament>) {
  const tournament = tournaments[tournamentId];
  if (!tournament) return [];

  const explicitChildren = tournament.childTournamentIds || [];
  const inferredChildren = Object.values(tournaments)
    .filter((candidate) => candidate.parentTournamentId === tournamentId)
    .map((candidate) => candidate.id);

  return Array.from(new Set([tournamentId, ...explicitChildren, ...inferredChildren]))
    .filter((id) => !!tournaments[id]);
}

function filterByTournament<T extends { tournamentId: string }>(
  items: Record<string, T>,
  tournamentIds: Set<string>
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(items).filter(([, item]) => tournamentIds.has(item.tournamentId))
  );
}

function publicPair(pair: Pair): Pair {
  return pickDefined({
    id: pair.id,
    teamName: pair.teamName,
    tournamentId: pair.tournamentId,
    isActive: pair.isActive !== false,
    checkedIn: pair.checkedIn,
    checkedInAt: pair.checkedInAt,
    seeding: pair.seeding,
    skillLevel: pair.skillLevel,
    // Only the fact, never the date or reason: spectators see "Withdrawn" instead of a team that lost twice.
    withdrawn: pair.withdrawnAt || pair.withdrawn ? true : undefined,
    createdAt: pair.createdAt,
    player1: { id: `${pair.id}-public-player-1`, name: '' },
    player2: { id: `${pair.id}-public-player-2`, name: '' },
  }) as Pair;
}

function publicAnnouncement(announcement: Announcement): Announcement {
  return {
    id: announcement.id,
    tournamentId: announcement.tournamentId,
    message: announcement.message,
    authorId: 'public',
    authorName: announcement.authorName,
    createdAt: announcement.createdAt,
    isPinned: announcement.isPinned,
  };
}

export function buildPublicTournamentSnapshot(
  tournamentId: string,
  tournaments: Record<string, Tournament>,
  pairs: Record<string, Pair>,
  matches: Record<string, Match>,
  groups: Record<string, Group>,
  courts: Record<string, Court>,
  announcements: Record<string, Announcement>,
  updatedAt = new Date().toISOString(),
  seekingPartners?: PublicSeekingPartner[]
): PublicTournamentSnapshot | null {
  const tournamentIds = new Set(collectTournamentIds(tournamentId, tournaments));
  if (tournamentIds.size === 0) return null;

  const snapshot: PublicSnapshotStores = {
    tournaments: Object.fromEntries(
      Object.entries(tournaments).filter(([id]) => tournamentIds.has(id))
    ),
    pairs: Object.fromEntries(
      Object.entries(pairs)
        .filter(([, pair]) => tournamentIds.has(pair.tournamentId))
        .map(([id, pair]) => [id, publicPair(pair)])
    ),
    matches: filterByTournament(matches, tournamentIds),
    groups: filterByTournament(groups, tournamentIds),
    courts: filterByTournament(courts, tournamentIds),
    announcements: Object.fromEntries(
      Object.entries(announcements)
        .filter(([, announcement]) => tournamentIds.has(announcement.tournamentId))
        .map(([id, announcement]) => [id, publicAnnouncement(announcement)])
    ),
  };

  if (!seekingPartners) return { ...snapshot, updatedAt };
  // Rebuilt field by field: nothing but id, category, first name and note can be published.
  const partners: Record<string, PublicSeekingPartner> = {};
  seekingPartners.forEach((candidate) => {
    const partner = sanitizePublicSeekingPartner(candidate);
    if (partner && tournamentIds.has(partner.categoryId)) partners[partner.id] = partner;
  });
  return { ...snapshot, seekingPartners: partners, updatedAt };
}

export function buildPublicTournamentSnapshots(
  tournaments: Record<string, Tournament>,
  pairs: Record<string, Pair>,
  matches: Record<string, Match>,
  groups: Record<string, Group>,
  courts: Record<string, Court>,
  announcements: Record<string, Announcement>,
  updatedAt = new Date().toISOString()
): Record<string, PublicTournamentSnapshot> {
  const publicRoots = Object.keys(tournaments);

  return Object.fromEntries(
    publicRoots
      .map((tournamentId) => [
        tournamentId,
        buildPublicTournamentSnapshot(
          tournamentId,
          tournaments,
          pairs,
          matches,
          groups,
          courts,
          announcements,
          updatedAt
        ),
      ] as const)
      .filter((entry): entry is [string, PublicTournamentSnapshot] => entry[1] !== null)
  );
}

export function buildPublicTournamentSnapshotUpdates({
  tournamentIds,
  deletedTournamentIds = [],
  tournaments,
  pairs,
  matches,
  groups,
  courts,
  announcements,
  seekingPartners,
  updatedAt = new Date().toISOString(),
}: PublicTournamentSnapshotUpdateInput): Record<string, PublicTournamentSnapshot | null> {
  const deletedIds = new Set(Array.from(deletedTournamentIds).filter(Boolean));
  const idsToUpdate = new Set(Array.from(tournamentIds).filter(Boolean));
  const updates: Record<string, PublicTournamentSnapshot | null> = {};

  deletedIds.forEach((tournamentId) => {
    updates[`publicTournaments/${tournamentId}`] = null;
    idsToUpdate.delete(tournamentId);
  });

  idsToUpdate.forEach((tournamentId) => {
    updates[`publicTournaments/${tournamentId}`] = buildPublicTournamentSnapshot(
      tournamentId,
      tournaments,
      pairs,
      matches,
      groups,
      courts,
      announcements,
      updatedAt,
      seekingPartners?.[tournamentId]
    );
  });

  return updates;
}
