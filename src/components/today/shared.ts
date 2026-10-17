import type { Match, TournamentStatus } from '../../types';

/** A match reduced to what the Today cards print. Built by the page; the cards never read stores. */
export interface TodayMatch {
  id: string;
  team1: string;
  team2: string;
  courtName?: string;
  /** e.g. "11-9" for a live match. */
  scoreLine?: string;
  /** e.g. "Group A · 10:00 · Court 2". */
  meta?: string;
  /** Where the row or button goes (the stage page, with `?match=` for live matches). */
  to: string;
}

/** Stage page that owns a match; `?match=<id>` opens the ScoringModal there for an in-progress match. */
export function stagePathFor(tournamentId: string, match: Pick<Match, 'stage'>): string {
  return `/tournament/${tournamentId}/${match.stage === 'group' ? 'groups' : 'knockout'}`;
}

export function matchRoute(tournamentId: string, match: Pick<Match, 'id' | 'stage'>): string {
  return `${stagePathFor(tournamentId, match)}?match=${match.id}`;
}

export function statusBadgeVariant(status: TournamentStatus): 'info' | 'warning' | 'purple' | 'success' {
  if (status === 'completed') return 'success';
  if (status === 'group_stage') return 'warning';
  if (status === 'knockout') return 'purple';
  return 'info';
}
