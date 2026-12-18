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

function isRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Latest time a synced record says it was touched: its own `updatedAt`, or for a match when it started / finished. */
function recordStamp(record: Record<string, unknown>): number {
  const stamps = ['updatedAt', 'completedAt', 'startedAt']
    .map((key) => (typeof record[key] === 'string' ? Date.parse(record[key] as string) : NaN))
    .filter((value) => Number.isFinite(value));
  return stamps.length > 0 ? Math.max(...stamps) : NaN;
}

const FINISHED = new Set(['completed', 'forfeit', 'cancelled']);

/**
 * Whether a write a previous session left in the offline queue may still be replayed. Replaying blindly can put an
 * old whole-record write over newer data another phone saved meanwhile, so it is skipped when the remote record is
 * newer than the queue (its own timestamp, or a match's started/completed time, which matches carry instead of
 * `updatedAt`) or when it would take a finished match back to a live or queued one.
 */
export function shouldReplayPersistedWrite(
  persistedValue: unknown,
  remote: unknown,
  savedAt: number
): boolean {
  if (!isRecordValue(remote)) return true;
  const remoteStamp = recordStamp(remote);
  if (savedAt > 0 && remoteStamp > savedAt) return false;
  if (
    isRecordValue(persistedValue)
    && typeof remote.status === 'string' && FINISHED.has(remote.status)
    && typeof persistedValue.status === 'string' && !FINISHED.has(persistedValue.status)
  ) {
    return false;
  }
  return true;
}

/** Approximate UTF-8 byte size of a sync payload, for dev instrumentation. */
export function estimateJsonBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value) ?? '').length;
  } catch {
    return 0;
  }
}
