import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useAnnouncementStore } from '../stores/announcementStore';
import type { CategoryConfig, Group, Match, Tournament } from '../types';

function categoryCourtNames(category: CategoryConfig | undefined, child: Tournament, parentCourtNames?: string[]): string[] {
  const configuredNames = category?.courtNames?.map((name) => name.trim()).filter(Boolean) || [];
  return Array.from({ length: child.numberOfCourts }, (_, index) => (
    configuredNames[index]
      || parentCourtNames?.[index]
      || `Court ${index + 1}`
  ));
}

/** Delete a single tournament and all its data (matches, groups, courts, pairs, etc.) */
function deleteSingleTournament(tournamentId: string): void {
  useMatchStore.getState().deleteMatchesByTournament(tournamentId);
  useGroupStore.getState().deleteGroupsByTournament(tournamentId);
  useCourtStore.getState().deleteCourtsByTournament(tournamentId);
  usePairStore.getState().deletePairsByTournament(tournamentId);
  useScoreHistoryStore.getState().deleteEventsByTournament(tournamentId);
  useAnnouncementStore.getState().deleteAnnouncementsByTournament(tournamentId);

  // Remove bracket data from localStorage
  try {
    localStorage.removeItem(`badminton-bracket-${tournamentId}`);
  } catch {
    // Ignore localStorage errors
  }

  useTournamentStore.getState().deleteTournament(tournamentId);
}

export function deleteTournamentCascade(tournamentId: string): void {
  const tournament = useTournamentStore.getState().getTournament(tournamentId);

  // If this is a parent with Tourny Style children, delete all children first
  if (tournament?.childTournamentIds?.length) {
    for (const childId of tournament.childTournamentIds) {
      deleteSingleTournament(childId);
    }
  }

  // Delete the tournament itself
  deleteSingleTournament(tournamentId);
}

/**
 * Fully disable Tourny Style on a parent: delete ALL child tournaments and their
 * data (pairs, matches, groups, courts, score history, announcements, bracket).
 * Clears parent's tournyStyle flags.
 */
export function disableTournyStyleCascade(parentId: string): void {
  const parent = useTournamentStore.getState().getTournament(parentId);
  if (!parent) return;
  const childIds = parent.childTournamentIds || [];
  for (const childId of childIds) {
    deleteSingleTournament(childId);
  }
  useTournamentStore.getState().updateTournament(parentId, {
    childTournamentIds: undefined,
    tournyStyleEnabled: false,
    tournyStyleCategories: undefined,
  });
}

/**
 * Duplicate a tournament including its court records. The store's
 * duplicateTournament copies the tournament (and rebuilds Tourny Style child
 * lanes) but owns no court data, so without this cascade the copy has zero
 * courts until Advanced Settings is re-saved.
 */
export function duplicateTournamentCascade(sourceId: string, newName: string): string | null {
  const store = useTournamentStore.getState();
  const courtStore = useCourtStore.getState();
  const source = store.getTournament(sourceId);
  if (!source) return null;

  const newId = store.duplicateTournament(sourceId, newName);
  if (!newId) return null;

  const duplicated = store.getTournament(newId);
  if (!duplicated) return newId;

  const sourceCourtNames = courtStore.getCourtsByTournament(sourceId).map((court) => court.name);
  courtStore.createCourts(newId, duplicated.numberOfCourts, sourceCourtNames);

  for (const child of store.getChildTournaments(newId)) {
    const category = duplicated.tournyStyleCategories?.find((c) => c.id === child.categoryId);
    courtStore.createCourts(child.id, child.numberOfCourts, categoryCourtNames(category, child, sourceCourtNames));
  }

  return newId;
}

/**
 * Reconcile child tournaments against the current list of active categories:
 * - Active categories without a child → create new child (with courts)
 * - Existing children whose category is no longer active → delete child + data
 * - Remaining children keep their IDs (preserve pairs/matches/etc.)
 * Updates parent's tournyStyleCategories and childTournamentIds.
 */
export function reconcileChildTournaments(
  parentId: string,
  categories: CategoryConfig[],
  courtNames?: string[]
): void {
  const store = useTournamentStore.getState();
  const parent = store.getTournament(parentId);
  if (!parent) return;

  const activeCategories = categories.filter(c => c.isActive);
  const existingChildren = store.getChildTournaments(parentId);

  // 1) Delete children whose category is no longer active
  const keepCategoryIds = new Set(activeCategories.map(c => c.id));
  const remainingChildIds: string[] = [];
  for (const child of existingChildren) {
    if (child.categoryId && keepCategoryIds.has(child.categoryId)) {
      remainingChildIds.push(child.id);
    } else {
      deleteSingleTournament(child.id);
    }
  }

  // 2) Create children for newly-active categories
  const existingCategoryIds = new Set(
    existingChildren
      .filter(c => c.categoryId && keepCategoryIds.has(c.categoryId))
      .map(c => c.categoryId as string)
  );
  const toCreate = activeCategories.filter(c => !existingCategoryIds.has(c.id));
  if (toCreate.length > 0) {
    const createdIds = store.createChildTournaments(parentId, toCreate.map(c => ({ ...c, isActive: true })));
    // createChildTournaments overwrites childTournamentIds with ONLY the newly-created ones.
    // We must merge with the remaining ones.
    remainingChildIds.push(...createdIds);
    // Copy courts to each new child
    const { createCourts } = useCourtStore.getState();
    for (const childId of createdIds) {
      const child = store.getTournament(childId);
      if (!child) continue;
      const category = categories.find(c => c.id === child.categoryId);
      const names = categoryCourtNames(category, child, courtNames);
      createCourts(childId, child.numberOfCourts, names);
    }
  }

  // 3) Final parent update — authoritative category list + merged child IDs
  store.updateTournament(parentId, {
    tournyStyleEnabled: activeCategories.length > 0,
    tournyStyleCategories: categories,
    childTournamentIds: remainingChildIds.length > 0 ? remainingChildIds : undefined,
  });

  // 4) Sync settings to all surviving children
  store.syncChildSettings(parentId);

  // 5) Reconcile court records for surviving children when court count or names changed
  const finalChildren = store.getChildTournaments(parentId);
  for (const child of finalChildren) {
    const category = categories.find(c => c.id === child.categoryId);
    // Also clears dangling court ids (clearDanglingCourtIds), repairing ones left by older saves.
    reconcileCourtsByName(child.id, categoryCourtNames(category, child, courtNames).slice(0, child.numberOfCourts), child.numberOfCourts);
  }
}

/**
 * Make a tournament's courts match `names` without churning ids, so the groups and matches already
 * sitting on a court keep it: a court whose name stays keeps its record, a renamed slot renames a
 * leftover court in place, missing names are created, and leftover courts are removed unless a match
 * is live on them.
 */
export function reconcileCourtsByName(tournamentId: string, names: string[], count: number) {
  const courtStore = useCourtStore.getState();
  const existing = courtStore.getCourtsByTournament(tournamentId);
  const target = Array.from({ length: count }, (_, idx) => names[idx] || `Court ${idx + 1}`);
  const kept = new Set<string>();
  const leftover = existing.filter((court) => {
    if (target.includes(court.name) && !kept.has(court.name)) {
      kept.add(court.name);
      return false;
    }
    return true;
  });
  const missing = target.filter((name) => !kept.has(name));
  const renames = Math.min(leftover.length, missing.length);
  for (let idx = 0; idx < renames; idx++) courtStore.updateCourtName(leftover[idx].id, missing[idx]);
  for (const court of leftover.slice(renames)) {
    if (court.status === 'in_use') console.warn(`[reconcileCourtsByName] Keeping ${court.name}: a match is live on it`);
    else courtStore.deleteCourt(court.id);
  }
  if (missing.length > renames) courtStore.createCourts(tournamentId, missing.length - renames, missing.slice(renames));
  clearDanglingCourtIds(tournamentId);
}

/**
 * Drop court ids that point at a court record this tournament no longer has, from its groups and from
 * matches that have not started (live and finished matches keep theirs as history). The key is deleted,
 * not set to undefined, so the Firebase write stays clean. Returns how many records were repaired.
 */
export function clearDanglingCourtIds(tournamentId: string): number {
  const validCourtIds = new Set(useCourtStore.getState().getCourtsByTournament(tournamentId).map((court) => court.id));
  const isDangling = (courtId?: string) => !!courtId && !validCourtIds.has(courtId);

  const { groups } = useGroupStore.getState();
  const groupFixes: Record<string, Group> = {};
  for (const group of Object.values(groups)) {
    if (group.tournamentId !== tournamentId || !isDangling(group.courtId)) continue;
    const { courtId: _dropped, ...rest } = group;
    groupFixes[group.id] = rest;
  }

  const { matches } = useMatchStore.getState();
  const matchFixes: Record<string, Match> = {};
  for (const match of Object.values(matches)) {
    if (match.tournamentId !== tournamentId || match.status !== 'scheduled' || !isDangling(match.courtId)) continue;
    const { courtId: _dropped, ...rest } = match;
    matchFixes[match.id] = rest;
  }

  // Only write when something changed: every setState is a Firebase sync and a persist write.
  if (Object.keys(groupFixes).length > 0) useGroupStore.setState((state) => ({ groups: { ...state.groups, ...groupFixes } }));
  if (Object.keys(matchFixes).length > 0) useMatchStore.setState((state) => ({ matches: { ...state.matches, ...matchFixes } }));
  return Object.keys(groupFixes).length + Object.keys(matchFixes).length;
}

/** Pairs currently on court: a match involving one of them cannot start yet. */
export function getBusyPairIds(matches: Iterable<Match>): Set<string> {
  const busy = new Set<string>();
  for (const match of matches) {
    if (match.status !== 'in_progress') continue;
    busy.add(match.pair1Id);
    busy.add(match.pair2Id);
  }
  return busy;
}

/**
 * The court a match belongs to: its own court when that record exists, else its group's court when that
 * exists, else none (unassigned). A court id with no court record behind it counts as unassigned.
 */
export function resolveMatchCourtId(
  match: Pick<Match, 'courtId' | 'groupId'>,
  courtById: { has: (id: string) => boolean },
  groupsById: Record<string, Pick<Group, 'courtId'> | undefined>
): string | undefined {
  if (match.courtId && courtById.has(match.courtId)) return match.courtId;
  const groupCourtId = match.groupId ? groupsById[match.groupId]?.courtId : undefined;
  return groupCourtId && courtById.has(groupCourtId) ? groupCourtId : undefined;
}

/**
 * Courts that belong to a group still playing (it has a match not yet started), other than `exceptGroupId`.
 * A free one of these is not a fallback for an unassigned match: that group's next match is waiting for it.
 */
export function getClaimedGroupCourtIds(
  matches: Iterable<Match>,
  groupsById: Record<string, Pick<Group, 'courtId'> | undefined>,
  exceptGroupId?: string
): Set<string> {
  const claimed = new Set<string>();
  for (const match of matches) {
    if (match.status !== 'scheduled' || !match.groupId || match.groupId === exceptGroupId) continue;
    const courtId = groupsById[match.groupId]?.courtId;
    if (courtId) claimed.add(courtId);
  }
  return claimed;
}
