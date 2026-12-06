import { groupResultFeedsKnockout } from '../utils/knockoutMaintenance';
import type { Court, Match, MatchScore, MatchStatus, ScoreChangeEvent, SetScore } from '../types';
import { getMatchScoreRevision } from '../utils/scoreRevision';

type MatchCommandType = 'start' | 'unstart' | 'progress' | 'complete' | 'forfeit' | 'release-court' | 'restore';

export type MatchCommandErrorCode =
  | 'match_not_found'
  | 'court_not_found'
  | 'stale_match'
  | 'stale_court'
  | 'invalid_status'
  | 'invalid_winner'
  | 'court_occupied';

export interface MatchCommandContext {
  matches: Record<string, Match>;
  courts: Record<string, Court>;
  now: string;
  createEventId: () => string;
}

export interface MatchCommandOptions {
  expectedRevision?: string | null;
  now?: string;
  eventId?: string;
}

interface MatchCommandBase {
  type: MatchCommandType;
}

export interface MatchStartCommand extends MatchCommandBase {
  type: 'start';
  matchId: string;
  expectedRevision?: string | null;
}

/**
 * Puts a match that was started by mistake back to scheduled: clears startedAt and any saved
 * (unfinished) sets and frees the court it holds. Never applies to a decided match.
 */
export interface MatchUnstartCommand extends MatchCommandBase {
  type: 'unstart';
  matchId: string;
  expectedRevision?: string | null;
}

/** Saves the sets played so far on a live match. The match stays in progress and does not count as a result. */
export interface MatchProgressCommand extends MatchCommandBase {
  type: 'progress';
  matchId: string;
  score: MatchScore;
  expectedRevision?: string | null;
}

export interface MatchCompleteCommand extends MatchCommandBase {
  type: 'complete';
  matchId: string;
  score: MatchScore;
  expectedRevision?: string | null;
}

export interface MatchForfeitCommand extends MatchCommandBase {
  type: 'forfeit';
  matchId: string;
  winnerId: string;
  /** Sets the winner is awarded (majority of the tournament's effective set count). Defaults to 2. */
  setsToWin?: number;
  /** Points recorded per walkover set (the tournament's pointsPerSet). Defaults to 21 for back-compat. */
  pointsPerSet?: number;
  expectedRevision?: string | null;
}

export interface ReleaseCourtCommand extends MatchCommandBase {
  type: 'release-court';
  courtId: string;
  matchId?: string;
  expectedCourtRevision?: string | null;
}

/**
 * Score History undo: puts a match back to an earlier status and score. Unlike a plain field patch it keeps the
 * court in step: a result taken back re-claims the court (when nothing live holds it), a start taken back frees it.
 */
export interface MatchRestoreCommand extends MatchCommandBase {
  type: 'restore';
  matchId: string;
  status: MatchStatus;
  score: MatchScore;
  description?: string;
  expectedRevision?: string | null;
}

export type MatchCommand =
  | MatchRestoreCommand
  | MatchStartCommand
  | MatchUnstartCommand
  | MatchProgressCommand
  | MatchCompleteCommand
  | MatchForfeitCommand
  | ReleaseCourtCommand;

export interface MatchCommandPatch {
  matches: Record<string, Match>;
  courts: Record<string, Court>;
  scoreHistoryEvents: Record<string, ScoreChangeEvent>;
}

export type MatchCommandResult =
  | {
      ok: true;
      command: MatchCommandType;
      patch: MatchCommandPatch;
      nextMatch?: Match;
      nextCourt?: Court;
      nextRevision?: string;
    }
  | {
      ok: false;
      command: MatchCommandType;
      code: MatchCommandErrorCode;
      message: string;
      currentRevision?: string;
    };

export function getCourtCommandRevision(court: Court): string {
  return JSON.stringify({
    status: court.status,
    currentMatchId: court.currentMatchId || null,
    matchesPlayed: court.matchesPlayed,
  });
}

export function buildMatchCommandFirebaseUpdates(patch: MatchCommandPatch): Record<string, unknown> {
  const updates: Record<string, unknown> = {};

  Object.entries(patch.matches).forEach(([id, match]) => {
    updates[`matches/${id}`] = match;
  });
  Object.entries(patch.courts).forEach(([id, court]) => {
    updates[`courts/${id}`] = court;
  });
  Object.entries(patch.scoreHistoryEvents).forEach(([id, event]) => {
    updates[`scoreHistory/${id}`] = event;
  });

  return updates;
}

export function buildMatchCommand(
  context: MatchCommandContext,
  command: MatchCommand
): MatchCommandResult {
  if (command.type !== 'release-court') {
    const target = context.matches[command.matchId];
    const starting = (command.type === 'start' && target?.status === 'scheduled')
      || (command.type === 'restore' && command.status === 'in_progress' && target?.status !== 'in_progress');
    if (starting && target
      && Object.values(context.matches).some(m => m.id !== target.id && m.tournamentId === target.tournamentId
        && m.status === 'in_progress'
        && [m.pair1Id, m.pair2Id].some(id => id === target.pair1Id || id === target.pair2Id))) {
      return { ok: false, command: command.type, code: 'invalid_status', message: 'One of these teams is already on court.' };
    }
    if (target && isTerminalStatus(target.status) && groupResultFeedsKnockout(target, Object.values(context.matches))) {
      return { ok: false, command: command.type, code: 'invalid_status', message: 'A knockout fixture already uses this group result.' };
    }
  }
  switch (command.type) {
    case 'start':
      return buildStartCommand(context, command);
    case 'unstart':
      return buildUnstartCommand(context, command);
    case 'progress':
      return buildProgressCommand(context, command);
    case 'complete':
      return buildCompleteCommand(context, command);
    case 'forfeit':
      return buildForfeitCommand(context, command);
    case 'release-court':
      return buildReleaseCourtCommand(context, command);
    case 'restore':
      return buildRestoreCommand(context, command);
  }
}

function emptyPatch(): MatchCommandPatch {
  return { matches: {}, courts: {}, scoreHistoryEvents: {} };
}

function isTerminalStatus(status: MatchStatus) {
  return status === 'completed' || status === 'forfeit' || status === 'cancelled';
}

function hasValidWinner(match: Match, score: MatchScore) {
  return !score.winnerId || score.winnerId === match.pair1Id || score.winnerId === match.pair2Id;
}

function staleMatchResult(
  command: MatchCommandType,
  match: Match,
  expectedRevision?: string | null
): MatchCommandResult | null {
  if (!expectedRevision) return null;

  const currentRevision = getMatchScoreRevision(match);
  if (currentRevision === expectedRevision) return null;

  return {
    ok: false,
    command,
    code: 'stale_match',
    message: 'Match changed after the command was prepared.',
    currentRevision,
  };
}

function getMatchOrError(
  context: MatchCommandContext,
  command: MatchCommandType,
  matchId: string
): Match | MatchCommandResult {
  const match = context.matches[matchId];
  if (match) return match;

  return {
    ok: false,
    command,
    code: 'match_not_found',
    message: `Match ${matchId} was not found.`,
  };
}

function isCommandError(value: Match | MatchCommandResult): value is MatchCommandResult {
  return 'ok' in value;
}

function buildScoreEvent(
  context: MatchCommandContext,
  match: Match,
  newScore: MatchScore,
  newStatus: MatchStatus,
  type: ScoreChangeEvent['type'],
  description: string
): ScoreChangeEvent {
  return {
    id: context.createEventId(),
    matchId: match.id,
    tournamentId: match.tournamentId,
    timestamp: context.now,
    type,
    previousScore: match.score,
    newScore,
    previousStatus: match.status,
    newStatus,
    description,
  };
}

function withOptionalCourtRelease(
  context: MatchCommandContext,
  match: Match,
  patch: MatchCommandPatch
): MatchCommandResult | null {
  if (!match.courtId) return null;

  const court = context.courts[match.courtId];
  if (!court) return null;

  if (court.currentMatchId && court.currentMatchId !== match.id) {
    return null;
  }

  if (court.status !== 'in_use' && !court.currentMatchId) return null;

  patch.courts[court.id] = {
    ...court,
    status: 'available',
    currentMatchId: undefined,
    matchesPlayed: court.matchesPlayed + 1,
  };

  return null;
}

function success(
  command: MatchCommandType,
  patch: MatchCommandPatch,
  nextMatch?: Match,
  nextCourt?: Court
): MatchCommandResult {
  return {
    ok: true,
    command,
    patch,
    nextMatch,
    nextCourt,
    nextRevision: nextMatch ? getMatchScoreRevision(nextMatch) : undefined,
  };
}

function buildStartCommand(
  context: MatchCommandContext,
  command: MatchStartCommand
): MatchCommandResult {
  const matchOrError = getMatchOrError(context, command.type, command.matchId);
  if (isCommandError(matchOrError)) return matchOrError;

  const match = matchOrError;
  const stale = staleMatchResult(command.type, match, command.expectedRevision);
  if (stale) return stale;

  if (match.status === 'in_progress' || isTerminalStatus(match.status)) {
    return success(command.type, emptyPatch(), match);
  }

  const patch = emptyPatch();
  let nextCourt: Court | undefined;
  // A court problem never blocks scoring: the match starts either way, and only the court record is skipped.
  let courtId = match.courtId;

  if (courtId) {
    const court = context.courts[courtId];
    const holder = court?.currentMatchId && court.currentMatchId !== match.id ? context.matches[court.currentMatchId] : undefined;
    if (!court) {
      // The court was removed in Settings: drop the dangling id so the match can be put on a real court.
      courtId = undefined;
    } else if (holder?.status === 'in_progress' || court.status === 'maintenance') {
      // Score entry is still possible, but the public board must not send players to an unavailable court.
      courtId = undefined;
    } else {
      // Free, or held by a match that already finished (a court that was never released).
      nextCourt = { ...court, status: 'in_use', currentMatchId: match.id };
      patch.courts[court.id] = nextCourt;
    }
  }

  const nextMatch: Match = {
    ...match,
    status: 'in_progress' as MatchStatus,
    startedAt: context.now,
  };
  if (courtId) nextMatch.courtId = courtId;
  else delete nextMatch.courtId;
  const event = buildScoreEvent(
    context,
    match,
    match.score,
    'in_progress',
    'match_start',
    'Match started'
  );

  patch.matches[match.id] = nextMatch;
  patch.scoreHistoryEvents[event.id] = event;

  return success(command.type, patch, nextMatch, nextCourt);
}

function buildUnstartCommand(
  context: MatchCommandContext,
  command: MatchUnstartCommand
): MatchCommandResult {
  const matchOrError = getMatchOrError(context, command.type, command.matchId);
  if (isCommandError(matchOrError)) return matchOrError;

  const match = matchOrError;
  const stale = staleMatchResult(command.type, match, command.expectedRevision);
  if (stale) return stale;

  if (match.status !== 'in_progress') {
    return {
      ok: false,
      command: command.type,
      code: 'invalid_status',
      message: 'Only a match in progress can be put back to not started.',
    };
  }

  if (match.score.isComplete || match.score.winnerId) {
    return {
      ok: false,
      command: command.type,
      code: 'invalid_status',
      message: 'This match already has a result. Edit the score instead.',
    };
  }

  const patch = emptyPatch();
  let nextCourt: Court | undefined;
  const court = match.courtId ? context.courts[match.courtId] : undefined;
  // Only free the court when this match holds it; no match was played, so matchesPlayed stays.
  if (court && court.currentMatchId === match.id) {
    nextCourt = { ...court, status: 'available', currentMatchId: undefined };
    patch.courts[court.id] = nextCourt;
  }

  const score: MatchScore = {
    sets: [],
    setsWonByPair1: 0,
    setsWonByPair2: 0,
    totalPointsPair1: 0,
    totalPointsPair2: 0,
    isComplete: false,
  };
  const nextMatch: Match = { ...match, score, status: 'scheduled' as MatchStatus };
  delete nextMatch.startedAt;
  // Reuses 'score_undo' so the event passes the deployed scoreHistory rules (no new event type).
  const event = buildScoreEvent(
    context,
    match,
    score,
    'scheduled',
    'score_undo',
    'Match put back to not started'
  );

  patch.matches[match.id] = nextMatch;
  patch.scoreHistoryEvents[event.id] = event;

  return success(command.type, patch, nextMatch, nextCourt);
}

function buildProgressCommand(
  context: MatchCommandContext,
  command: MatchProgressCommand
): MatchCommandResult {
  const matchOrError = getMatchOrError(context, command.type, command.matchId);
  if (isCommandError(matchOrError)) return matchOrError;

  const match = matchOrError;
  const stale = staleMatchResult(command.type, match, command.expectedRevision);
  if (stale) return stale;

  // Only a live match can hold partial sets: a finished match must never be pulled back to in-progress here.
  if (match.status !== 'in_progress') {
    return {
      ok: false,
      command: command.type,
      code: 'invalid_status',
      message: 'Progress can only be saved while the match is in progress.',
    };
  }

  if (command.score.isComplete || command.score.winnerId) {
    return {
      ok: false,
      command: command.type,
      code: 'invalid_status',
      message: 'The match is already decided. Use Save Score to finish it.',
    };
  }

  const score: MatchScore = { ...command.score, isComplete: false };
  delete score.winnerId;

  const patch = emptyPatch();
  const nextMatch = { ...match, score };
  const event = buildScoreEvent(
    context,
    match,
    score,
    'in_progress',
    'score_update',
    'Set score saved (match in progress)'
  );

  patch.matches[match.id] = nextMatch;
  patch.scoreHistoryEvents[event.id] = event;

  return success(command.type, patch, nextMatch, undefined);
}

function buildCompleteCommand(
  context: MatchCommandContext,
  command: MatchCompleteCommand
): MatchCommandResult {
  const matchOrError = getMatchOrError(context, command.type, command.matchId);
  if (isCommandError(matchOrError)) return matchOrError;

  const match = matchOrError;
  const stale = staleMatchResult(command.type, match, command.expectedRevision);
  if (stale) return stale;

  if (match.status === 'forfeit' || match.status === 'cancelled') {
    return {
      ok: false,
      command: command.type,
      code: 'invalid_status',
      message: `Cannot complete a ${match.status} match.`,
    };
  }

  if (!hasValidWinner(match, command.score)) {
    return {
      ok: false,
      command: command.type,
      code: 'invalid_winner',
      message: 'Cannot complete match: winner is not part of the match.',
    };
  }

  const patch = emptyPatch();
  const releaseError = withOptionalCourtRelease(
    context,
    match,
    patch
  );
  if (releaseError) return { ...releaseError, command: command.type };

  const nextMatch = {
    ...match,
    score: command.score,
    status: 'completed' as MatchStatus,
    completedAt: context.now,
  };
  const eventType: ScoreChangeEvent['type'] =
    match.status === 'completed' ? 'score_update' : 'match_complete';
  const event = buildScoreEvent(
    context,
    match,
    command.score,
    'completed',
    eventType,
    eventType === 'score_update' ? 'Score edited' : 'Match completed'
  );

  patch.matches[match.id] = nextMatch;
  patch.scoreHistoryEvents[event.id] = event;

  return success(command.type, patch, nextMatch, match.courtId ? patch.courts[match.courtId] : undefined);
}

function buildForfeitCommand(
  context: MatchCommandContext,
  command: MatchForfeitCommand
): MatchCommandResult {
  const matchOrError = getMatchOrError(context, command.type, command.matchId);
  if (isCommandError(matchOrError)) return matchOrError;

  const match = matchOrError;
  const stale = staleMatchResult(command.type, match, command.expectedRevision);
  if (stale) return stale;

  if (isTerminalStatus(match.status)) {
    return success(command.type, emptyPatch(), match);
  }

  if (command.winnerId !== match.pair1Id && command.winnerId !== match.pair2Id) {
    return {
      ok: false,
      command: command.type,
      code: 'invalid_winner',
      message: 'Cannot forfeit match: winner is not part of the match.',
    };
  }

  const setsToWin = Math.max(1, command.setsToWin || 2);
  const pointsPerSet = Math.max(1, command.pointsPerSet || 21);
  const sets: SetScore[] = Array.from({ length: setsToWin }, () => ({
    pair1Points: command.winnerId === match.pair1Id ? pointsPerSet : 0,
    pair2Points: command.winnerId === match.pair2Id ? pointsPerSet : 0,
    isComplete: true,
    winnerId: command.winnerId,
  }));
  const score: MatchScore = {
    sets,
    setsWonByPair1: command.winnerId === match.pair1Id ? setsToWin : 0,
    setsWonByPair2: command.winnerId === match.pair2Id ? setsToWin : 0,
    totalPointsPair1: sets.reduce((total, set) => total + set.pair1Points, 0),
    totalPointsPair2: sets.reduce((total, set) => total + set.pair2Points, 0),
    winnerId: command.winnerId,
    isComplete: true,
  };

  const patch = emptyPatch();
  const releaseError = withOptionalCourtRelease(
    context,
    match,
    patch
  );
  if (releaseError) return { ...releaseError, command: command.type };

  const nextMatch = {
    ...match,
    score,
    status: 'forfeit' as MatchStatus,
    completedAt: context.now,
  };
  const event = buildScoreEvent(
    context,
    match,
    score,
    'forfeit',
    'match_forfeit',
    'Match forfeited'
  );

  patch.matches[match.id] = nextMatch;
  patch.scoreHistoryEvents[event.id] = event;

  return success(command.type, patch, nextMatch, match.courtId ? patch.courts[match.courtId] : undefined);
}

function buildRestoreCommand(
  context: MatchCommandContext,
  command: MatchRestoreCommand
): MatchCommandResult {
  const matchOrError = getMatchOrError(context, command.type, command.matchId);
  if (isCommandError(matchOrError)) return matchOrError;

  const match = matchOrError;
  const stale = staleMatchResult(command.type, match, command.expectedRevision);
  if (stale) return stale;

  const patch = emptyPatch();
  const wasTerminal = isTerminalStatus(match.status);
  const willBeTerminal = isTerminalStatus(command.status);
  const court = match.courtId ? context.courts[match.courtId] : undefined;
  let nextCourt: Court | undefined;

  if (court && court.status !== 'maintenance') {
    const holder = court.currentMatchId && court.currentMatchId !== match.id ? context.matches[court.currentMatchId] : undefined;
    const holdsCourt = court.currentMatchId === match.id;
    if (command.status === 'in_progress') {
      // A result taken back: the match is live again, so it takes its court back unless another live match has it.
      if (holder?.status !== 'in_progress') {
        nextCourt = {
          ...court,
          status: 'in_use',
          currentMatchId: match.id,
          // The result released the court and counted a match there; that match is not played any more.
          matchesPlayed: wasTerminal && !holdsCourt ? Math.max(0, court.matchesPlayed - 1) : court.matchesPlayed,
        };
      }
    } else if (command.status === 'scheduled') {
      if (holdsCourt) nextCourt = { ...court, status: 'available', currentMatchId: undefined };
    } else if (willBeTerminal && !wasTerminal) {
      withOptionalCourtRelease(context, match, patch);
    }
    if (nextCourt) patch.courts[court.id] = nextCourt;
  }

  const nextMatch: Match = { ...match, score: command.score, status: command.status };
  if (command.status === 'in_progress' && !nextCourt) delete nextMatch.courtId;
  if (command.status === 'scheduled') delete nextMatch.startedAt;
  else if (command.status === 'in_progress' && !nextMatch.startedAt) nextMatch.startedAt = context.now;
  if (!willBeTerminal) delete nextMatch.completedAt;
  else if (!nextMatch.completedAt) nextMatch.completedAt = context.now;

  // Reuses 'score_undo' so the event passes the deployed scoreHistory rules (no new event type).
  const event = buildScoreEvent(
    context,
    match,
    command.score,
    command.status,
    'score_undo',
    command.description || 'Change undone'
  );
  patch.matches[match.id] = nextMatch;
  patch.scoreHistoryEvents[event.id] = event;

  return success(command.type, patch, nextMatch, patch.courts[match.courtId ?? '']);
}

function buildReleaseCourtCommand(
  context: MatchCommandContext,
  command: ReleaseCourtCommand
): MatchCommandResult {
  const court = context.courts[command.courtId];
  if (!court) {
    return {
      ok: false,
      command: command.type,
      code: 'court_not_found',
      message: `Court ${command.courtId} was not found.`,
    };
  }

  if (command.expectedCourtRevision) {
    const currentRevision = getCourtCommandRevision(court);
    if (currentRevision !== command.expectedCourtRevision) {
      return {
        ok: false,
        command: command.type,
        code: 'stale_court',
        message: 'Court changed after the command was prepared.',
        currentRevision,
      };
    }
  }

  if (command.matchId && court.currentMatchId && court.currentMatchId !== command.matchId) {
    return {
      ok: false,
      command: command.type,
      code: 'court_occupied',
      message: `Court ${court.id} is occupied by match ${court.currentMatchId}.`,
    };
  }

  if (court.status !== 'in_use' && !court.currentMatchId) {
    return success(command.type, emptyPatch(), undefined, court);
  }

  const nextCourt = {
    ...court,
    status: 'available' as const,
    currentMatchId: undefined,
    // Only a court that was holding a match counts one played; a stuck "in use" flag with no match does not.
    matchesPlayed: court.currentMatchId ? court.matchesPlayed + 1 : court.matchesPlayed,
  };
  const patch = emptyPatch();
  patch.courts[court.id] = nextCourt;

  return success(command.type, patch, undefined, nextCourt);
}
