import { Group, Match, Pair, Tournament, TournamentStatus } from '../types';
import { getDisplayableTournamentMatches, getTournamentPlacementSummary } from './tournamentPlacements';

function isDone(match: Match): boolean {
  return match.status === 'completed' || match.status === 'forfeit';
}

export function deriveTournamentStatus(
  tournament: Tournament,
  groups: Group[],
  matches: Match[],
  pairs: Pair[]
): TournamentStatus {
  const pairNames = new Map(pairs.map((pair) => [pair.id, pair.teamName]));
  const displayableMatches = getDisplayableTournamentMatches(tournament, matches);
  const groupIds = new Set(groups.map((group) => group.id));
  const groupMatches = displayableMatches.filter(
    (match) => match.stage === 'group' && (!match.groupId || groupIds.has(match.groupId))
  );
  const groupStageExists = groups.length > 0 || groupMatches.length > 0;
  const groupStageDone = groupMatches.length > 0 && groupMatches.every(isDone);
  if (!tournament.knockoutBracket?.slots?.length && !tournament.finalPoolMatchIds?.length && matches.some(m => m.tournamentId === tournament.id && m.earlyGroupIds)) return 'group_stage';
  const placementSummary = getTournamentPlacementSummary(tournament, matches, pairNames);
  const placementCanCompleteTournament = placementSummary.source !== 'overall_results'
    || !groupStageExists
    || tournament.format === 'round_robin';
  if (placementSummary.complete && placementCanCompleteTournament) return 'completed';
  if (tournament.format === 'round_robin' && groupStageDone) return 'completed';

  const hasBracket = !!tournament.knockoutBracket?.slots.length;
  const hasKnockoutRoundRobin = displayableMatches.some((match) => match.stage === 'knockout_round_robin');
  const hasKnockoutMatches = displayableMatches.some(
    (match) => match.stage !== 'group' && match.stage !== 'knockout_round_robin'
  );
  const knockoutExists = hasBracket || hasKnockoutRoundRobin || hasKnockoutMatches;

  if (knockoutExists || (groupStageDone && tournament.status === 'knockout')) {
    return 'knockout';
  }

  if (groupStageExists) {
    return 'group_stage';
  }

  if (tournament.format === 'single_elimination' && pairs.length >= 2) {
    return 'knockout';
  }

  if (pairs.length > 0) {
    if (tournament.status === 'group_stage') return 'group_stage';
    return 'registration';
  }

  return tournament.status === 'setup' ? 'setup' : 'registration';
}

export function shouldSyncDerivedTournamentStatus(
  tournament: Tournament,
  derivedStatus: TournamentStatus
): boolean {
  if (tournament.status === derivedStatus) return false;

  // Parent Tourny Style tournaments aggregate child lanes, so avoid rewriting the
  // parent from child-specific data. Child tournaments and regular events are safe.
  if (tournament.tournyStyleEnabled && tournament.childTournamentIds?.length && !tournament.parentTournamentId) {
    return false;
  }

  return true;
}
