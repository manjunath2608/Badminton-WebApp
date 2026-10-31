import type { Court, Group, Match, MatchStage, Tournament } from '../types';
import { getTournamentBrackets } from './plateBracket';
import { getBusyPairIds, resolveMatchCourtId } from './tournamentActions';

/**
 * Courts play back to back with no fixed times: each court has the match on it now and an ordered
 * queue. A group's matches stay on the group's court in round order; knockout matches get a court
 * once one is free (see planKnockoutCourtAssignments). Shared by the spectator board and the
 * dispatcher so both agree on what "next on Court 3" means.
 */

const STAGE_ORDER: Record<MatchStage, number> = {
  group: 0,
  round_of_64: 1,
  round_of_32: 2,
  round_of_16: 3,
  quarterfinal: 4,
  semifinal: 5,
  third_place: 6,
  final: 7,
  knockout_round_robin: 8,
};

export interface CourtQueue {
  court: Court;
  /** The match being played on this court. */
  now?: Match;
  /** Matches waiting for this court, in playing order. */
  queue: Match[];
}

export interface CourtBoard {
  /** Every court, in name order ("Court 2" before "Court 10"). */
  courts: CourtQueue[];
  /** Knockout matches with both teams known that have no court yet: they take the next free one. */
  waiting: Match[];
}

const isPlayable = (match: Match) => !match.isBye && !!match.pair1Id && !!match.pair2Id;

/** Position of each knockout match inside its bracket, to keep a round in bracket order. */
export function bracketPositions(tournaments: Tournament[]): Map<string, number> {
  const positions = new Map<string, number>();
  tournaments.forEach((tournament) => getTournamentBrackets(tournament).forEach(({ bracket }) => {
    bracket.slots.forEach((slot) => { if (slot.matchId) positions.set(slot.matchId, slot.position); });
  }));
  return positions;
}

/** Playing order: group matches by round; knockout earliest round first, main before plate, bracket position. */
export function comparePlayingOrder(positions: Map<string, number> = new Map()) {
  return (a: Match, b: Match) => (
    (STAGE_ORDER[a.stage] ?? 9) - (STAGE_ORDER[b.stage] ?? 9)
    || (a.round ?? 0) - (b.round ?? 0)
    || (a.bracket === 'plate' ? 1 : 0) - (b.bracket === 'plate' ? 1 : 0)
    || (positions.get(a.id) ?? 0) - (positions.get(b.id) ?? 0)
    || a.id.localeCompare(b.id)
  );
}

export function compareCourtNames(a: Pick<Court, 'name'>, b: Pick<Court, 'name'>) {
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
}

export function buildCourtBoard(
  matches: Match[],
  courts: Court[],
  groups: Group[],
  positions?: Map<string, number>,
): CourtBoard {
  const courtIds = new Set(courts.map((court) => court.id));
  const groupsById = Object.fromEntries(groups.map((group) => [group.id, group]));
  const order = comparePlayingOrder(positions);
  const byCourt = new Map<string, CourtQueue>(
    [...courts].sort(compareCourtNames).map((court) => [court.id, { court, queue: [] }]),
  );
  const waiting: Match[] = [];

  matches.forEach((match) => {
    if (match.isBye) return;
    const courtId = resolveMatchCourtId(match, courtIds, groupsById);
    const entry = courtId ? byCourt.get(courtId) : undefined;
    if (match.status === 'in_progress') {
      if (entry && (!entry.now || (match.startedAt || '') < (entry.now.startedAt || ''))) entry.now = match;
      return;
    }
    if (match.status !== 'scheduled' || !isPlayable(match)) return;
    if (entry) entry.queue.push(match);
    else if (match.stage !== 'group') waiting.push(match);
  });

  byCourt.forEach((entry) => entry.queue.sort(order));
  return { courts: [...byCourt.values()], waiting: waiting.sort(order) };
}

/**
 * Knockout matches to put on courts that have nothing left to play: one per court, courts in name
 * order, matches in playing order, skipping teams still on court. Deterministic, so several admin
 * phones running it at once write the same assignments. Empty once every free court has a match.
 */
export function planKnockoutCourtAssignments(
  matches: Match[],
  courts: Court[],
  groups: Group[],
  positions?: Map<string, number>,
): Array<{ matchId: string; courtId: string }> {
  const board = buildCourtBoard(matches, courts, groups, positions);
  const busy = getBusyPairIds(matches);
  const matchById = new Map(matches.map((match) => [match.id, match]));
  // A court still flagged in use whose match is no longer live (finished, put back or gone) is not occupied: the flag
  // was never released. Treating it as free keeps one stale flag from stalling the knockout on that court. A court in
  // maintenance is never touched.
  const isReleasable = (court: Court) => court.status === 'available'
    || (court.status === 'in_use' && !(court.currentMatchId && matchById.get(court.currentMatchId)?.status === 'in_progress'));
  const free = board.courts
    .filter((entry) => isReleasable(entry.court) && !entry.now && entry.queue.length === 0)
    .map((entry) => entry.court);
  const ready = board.waiting.filter((match) => !busy.has(match.pair1Id) && !busy.has(match.pair2Id));
  const plan = free.slice(0, ready.length).map((court, index) => ({ matchId: ready[index].id, courtId: court.id }));

  // Phones that planned at the same moment from slightly different data can leave two knockout matches queued on one
  // court while another court sits empty. The second and later ones (never a group match) move to the empty courts.
  const spare = free.slice(ready.length);
  if (spare.length > 0) {
    const queuedKnockoutOnly = board.courts.filter((entry) => entry.queue.length > 1 && entry.queue.every((match) => match.stage !== 'group'));
    for (const entry of queuedKnockoutOnly) {
      for (const extra of entry.queue.slice(1)) {
        const court = spare[0];
        if (!court) break;
        if (busy.has(extra.pair1Id) || busy.has(extra.pair2Id)) continue;
        spare.shift();
        plan.push({ matchId: extra.id, courtId: court.id });
      }
    }
  }
  return plan;
}

export type TeamWhereabouts =
  | { kind: 'playing'; court: Court; match: Match }
  /** `ahead`: matches to finish on that court before this one (the one on court now included). */
  | { kind: 'queued'; court: Court; match: Match; ahead: number }
  | { kind: 'waiting'; match: Match }
  | { kind: 'none' };

/** Where a team plays next on the board: on court now, in a court's queue, or waiting for a free court. */
export function findTeamOnBoard(pairId: string, board: CourtBoard): TeamWhereabouts {
  const has = (match: Match) => match.pair1Id === pairId || match.pair2Id === pairId;
  for (const entry of board.courts) {
    if (entry.now && has(entry.now)) return { kind: 'playing', court: entry.court, match: entry.now };
  }
  let best: TeamWhereabouts = { kind: 'none' };
  for (const entry of board.courts) {
    const index = entry.queue.findIndex(has);
    if (index < 0) continue;
    const ahead = index + (entry.now ? 1 : 0);
    if (best.kind !== 'queued' || ahead < best.ahead) best = { kind: 'queued', court: entry.court, match: entry.queue[index], ahead };
  }
  if (best.kind === 'queued') return best;
  const waiting = board.waiting.find(has);
  return waiting ? { kind: 'waiting', match: waiting } : best;
}
