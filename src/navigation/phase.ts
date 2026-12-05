import { useCallback, useMemo } from 'react';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import type { Group, Match, Pair, Tournament, TournamentStatus } from '../types';
import { deriveTournamentStatus } from '../utils/tournamentProgress';
import { hasLiveDraw } from '../utils/liveKnockout';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';

/** prep = setup | registration; play = group_stage | knockout; done = completed. */
export type Phase = 'prep' | 'play' | 'done';

export function phaseOf(status: TournamentStatus): Phase {
  switch (status) {
    case 'group_stage':
    case 'knockout':
      return 'play';
    case 'completed':
      return 'done';
    case 'setup':
    case 'registration':
    default:
      return 'prep';
  }
}

export interface TournamentNavContext {
  tournament?: Tournament;
  /** `deriveTournamentStatus(...)`, never the raw `tournament.status`. For a Tourny-Style parent: see `usePhase`. */
  displayStatus?: TournamentStatus;
  phase?: Phase;
  knockoutGate: { allowed: boolean; reason?: string };
  /** `true` on a Tourny-Style parent with categories: the "Overview", which has no groups, matches or courts of its own. */
  isCategoryOverview: boolean;
  /** The reason a nav target is locked (`'knockout'` behind its gate; per-category pages on the Overview), or `undefined` when it is open. */
  lockReason(k: 'knockout' | string): string | undefined;
}

/** Pages that only show one category's data, so they are empty (and locked) on the Overview. */
export const CATEGORY_ONLY_PAGES: ReadonlySet<string> = new Set(['operations', 'groups', 'knockout', 'courts', 'stats', 'history']);

export const CATEGORY_OVERVIEW_LOCK_REASON = 'Pick a category above to open this page';

const STATUS_RANK: Record<TournamentStatus, number> = { setup: 0, registration: 1, group_stage: 2, knockout: 3, completed: 4 };

function deriveFor(tournament: Tournament, groups: Group[], matches: Match[], pairs: Pair[]) {
  const ownGroups = groups.filter((group) => group.tournamentId === tournament.id);
  const ownMatches = matches.filter((match) => match.tournamentId === tournament.id);
  const ownPairs = pairs.filter((pair) => pair.tournamentId === tournament.id && pair.isActive);
  const status = deriveTournamentStatus(tournament, ownGroups, ownMatches, ownPairs);
  const configured = tournament.settings.pairsAdvancingPerGroup || 1;
  const advancers = ownGroups.length === 1 ? Math.max(2, configured) : configured;
  const gate = getKnockoutStageGate(tournament, ownGroups, ownMatches, ownPairs, advancers);
  return { status, gate: hasLiveDraw(tournament, ownGroups, ownMatches) ? { ...gate, allowed: true } : gate };
}

function isParentWithChildren(tournament: Tournament): boolean {
  return !!tournament.tournyStyleEnabled && !!tournament.childTournamentIds?.length && !tournament.parentTournamentId;
}

function activeChildren(tournaments: Record<string, Tournament>, parent: Tournament): Tournament[] {
  const inactiveCategories = new Set(
    (parent.tournyStyleCategories ?? []).filter((category) => category.isActive === false).map((category) => category.id),
  );
  return Object.values(tournaments)
    .filter((child) => child.parentTournamentId === parent.id && !(child.categoryId && inactiveCategories.has(child.categoryId)))
    .sort((a, b) => (a.categoryLabel || '').localeCompare(b.categoryLabel || ''));
}

/**
 * Pure derivation shared by the hooks (and unit tests). A Tourny-Style PARENT has no groups or matches
 * of its own, so its status and phase come from its active children (categories switched off in the
 * parent's category list are ignored): the most advanced child wins.
 */
export function deriveNavContext(
  tournaments: Record<string, Tournament>,
  groups: Group[],
  matches: Match[],
  pairs: Pair[],
  id?: string,
): TournamentNavContext {
  const tournament = id ? tournaments[id] : undefined;
  const unavailable = { allowed: false, reason: 'Tournament unavailable' };
  if (!tournament) {
    return { tournament, knockoutGate: unavailable, isCategoryOverview: false, lockReason: () => undefined };
  }

  let displayStatus: TournamentStatus;
  let phase: Phase;
  let gate: { allowed: boolean; reason?: string };

  const children = isParentWithChildren(tournament) ? activeChildren(tournaments, tournament) : [];
  if (children.length === 0) {
    const own = deriveFor(tournament, groups, matches, pairs);
    displayStatus = own.status;
    phase = phaseOf(own.status);
    gate = own.gate;
  } else {
    const derived = children.map((child) => deriveFor(child, groups, matches, pairs));
    // Most advanced child wins (setup < registration < group_stage < knockout), but the event is
    // only `completed` when EVERY active category is: one finished category must not hide
    // the game-day tabs while other categories are still playing.
    const statuses = derived.map((entry) => entry.status);
    const unfinished = statuses.filter((status) => status !== 'completed');
    displayStatus = unfinished.length === 0
      ? 'completed'
      : unfinished.reduce((best, status) => (STATUS_RANK[status] > STATUS_RANK[best] ? status : best));
    phase = phaseOf(displayStatus);
    const open = derived.find((entry) => entry.gate.allowed);
    gate = open ? { allowed: true } : { allowed: false, reason: derived[0].gate.reason ?? 'Finish group stage first' };
  }

  const knockoutGate = gate.allowed ? { allowed: true } : { allowed: false, reason: gate.reason };
  const isCategoryOverview = children.length > 0;
  return {
    tournament,
    displayStatus,
    phase,
    knockoutGate,
    isCategoryOverview,
    lockReason: (k) => {
      if (isCategoryOverview && CATEGORY_ONLY_PAGES.has(k)) return CATEGORY_OVERVIEW_LOCK_REASON;
      return k === 'knockout' && !knockoutGate.allowed ? knockoutGate.reason ?? 'Locked' : undefined;
    },
  };
}

/**
 * Everything the navigation needs to know about one tournament, derived from the existing stores
 * (same selectors Layout already uses; no new subscriptions). Replaces the duplicated status / knockout
 * gate computation in Layout and BottomNav.
 */
export function useTournamentNavContext(id?: string): TournamentNavContext {
  const tournaments = useTournamentStore((s) => s.tournaments);
  const groupsRecord = useGroupStore((s) => s.groups);
  const matchesRecord = useMatchStore((s) => s.matches);
  const pairsRecord = usePairStore((s) => s.pairs);
  return useMemo(
    () => deriveNavContext(tournaments, Object.values(groupsRecord), Object.values(matchesRecord), Object.values(pairsRecord), id),
    [tournaments, groupsRecord, matchesRecord, pairsRecord, id],
  );
}

/** The phase of a tournament from its derived status; for a Tourny-Style parent, the phase of its active children. */
export function usePhase(tournamentId?: string): Phase | undefined {
  return useTournamentNavContext(tournamentId).phase;
}

/**
 * The stored status of a Tourny-Style parent never leaves 'registration' (it is not synced from its
 * categories), so every reader that shows or filters by status must go through this: a parent reads as
 * its categories do (all completed => completed, any under way => in progress), never behind its stored
 * value. Other tournaments keep their stored status.
 */
export function resolveDisplayStatus(tournament: Tournament, derived: TournamentStatus | undefined): TournamentStatus {
  if (!derived || !isParentWithChildren(tournament)) return tournament.status;
  return STATUS_RANK[derived] > STATUS_RANK[tournament.status] ? derived : tournament.status;
}

/** `statusOf(tournament)` for lists and cards (see resolveDisplayStatus). */
export function useDisplayStatusOf(): (tournament: Tournament) => TournamentStatus {
  const tournaments = useTournamentStore((s) => s.tournaments);
  const groupsRecord = useGroupStore((s) => s.groups);
  const matchesRecord = useMatchStore((s) => s.matches);
  const pairsRecord = usePairStore((s) => s.pairs);
  const byId = useMemo(() => {
    const statuses = new Map<string, TournamentStatus>();
    const parents = Object.values(tournaments).filter(isParentWithChildren);
    if (parents.length === 0) return statuses;
    const groups = Object.values(groupsRecord);
    const matches = Object.values(matchesRecord);
    const pairs = Object.values(pairsRecord);
    parents.forEach((parent) => {
      statuses.set(parent.id, resolveDisplayStatus(parent, deriveNavContext(tournaments, groups, matches, pairs, parent.id).displayStatus));
    });
    return statuses;
  }, [tournaments, groupsRecord, matchesRecord, pairsRecord]);
  return useCallback((tournament: Tournament) => byId.get(tournament.id) ?? tournament.status, [byId]);
}
