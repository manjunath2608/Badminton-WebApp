import type { Tournament } from '../types';

export type SyncCollectionKey =
  | 'tournaments'
  | 'pairs'
  | 'matches'
  | 'groups'
  | 'courts'
  | 'scoreHistory'
  | 'announcements';

export interface ChildRecordUpdates {
  updates: Record<string, unknown>;
  changedChildIds: string[];
  deletedChildIds: string[];
}

function recordsDiffer(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

export function buildChildRecordUpdates(
  path: string,
  nextData: Record<string, unknown>,
  previousData: Record<string, unknown> = {}
): ChildRecordUpdates {
  const updates: Record<string, unknown> = {};
  const changedChildIds: string[] = [];
  const deletedChildIds: string[] = [];
  const ids = new Set([...Object.keys(previousData), ...Object.keys(nextData)]);

  ids.forEach((id) => {
    const childPath = path ? `${path}/${id}` : id;

    if (!(id in nextData)) {
      updates[childPath] = null;
      changedChildIds.push(id);
      deletedChildIds.push(id);
      return;
    }

    if (!(id in previousData) || recordsDiffer(nextData[id], previousData[id])) {
      updates[childPath] = nextData[id];
      changedChildIds.push(id);
    }
  });

  return { updates, changedChildIds, deletedChildIds };
}

function tournamentIdsFromScopedRecords(
  nextData: Record<string, unknown>,
  previousData: Record<string, unknown>,
  childIds: string[]
): string[] {
  const tournamentIds = new Set<string>();

  childIds.forEach((id) => {
    const nextRecord = nextData[id] as { tournamentId?: unknown } | undefined;
    const previousRecord = previousData[id] as { tournamentId?: unknown } | undefined;
    if (typeof nextRecord?.tournamentId === 'string') tournamentIds.add(nextRecord.tournamentId);
    if (typeof previousRecord?.tournamentId === 'string') tournamentIds.add(previousRecord.tournamentId);
  });

  return Array.from(tournamentIds);
}

export function getTouchedTournamentIdsForSyncChange(
  key: SyncCollectionKey,
  nextData: Record<string, unknown>,
  previousData: Record<string, unknown>,
  childIds: string[]
): string[] {
  if (key === 'scoreHistory') return [];
  if (key === 'tournaments') return childIds;
  return tournamentIdsFromScopedRecords(nextData, previousData, childIds);
}

function addTournamentSnapshotContext(
  tournamentId: string,
  tournaments: Record<string, Tournament>,
  ids: Set<string>
) {
  ids.add(tournamentId);

  const tournament = tournaments[tournamentId];
  if (!tournament) return;

  if (tournament.parentTournamentId) {
    ids.add(tournament.parentTournamentId);
  }

  (tournament.childTournamentIds || []).forEach((childId) => ids.add(childId));

  Object.values(tournaments).forEach((candidate) => {
    if (candidate.parentTournamentId === tournamentId) {
      ids.add(candidate.id);
    }
  });
}

export function getPublicSnapshotIdsForTournamentIds(
  tournamentIds: Iterable<string>,
  tournaments: Record<string, Tournament>,
  previousTournaments: Record<string, Tournament> = {}
): string[] {
  const ids = new Set<string>();

  Array.from(tournamentIds)
    .filter(Boolean)
    .forEach((tournamentId) => {
      addTournamentSnapshotContext(tournamentId, tournaments, ids);
      addTournamentSnapshotContext(tournamentId, previousTournaments, ids);
    });

  return Array.from(ids);
}
