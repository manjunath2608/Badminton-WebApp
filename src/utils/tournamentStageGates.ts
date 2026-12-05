import { Group, Match, Pair, Tournament } from '../types';
import { getDisplayableTournamentMatches } from './tournamentPlacements';
import { getWithdrawnPairIds } from './tournamentEligibility';
import { ensureArray } from './firebaseSanitize';

export interface GroupStageProgress {
  totalMatches: number;
  completedMatches: number;
  done: boolean;
  qualifiedPairCount: number;
}

export interface StageGate {
  allowed: boolean;
  reason?: string;
  actionLabel?: string;
  actionRoute?: string;
  progress: GroupStageProgress;
}

function isDone(match: Match): boolean {
  return match.status === 'completed' || match.status === 'forfeit';
}

export function getGroupStageProgress(
  groups: Group[],
  matches: Match[],
  advancersPerGroup: number,
  targetQualifiedTeams?: number,
  /** Withdrawn teams: they cannot qualify, so they are left out of the qualified-team count. */
  withdrawnPairIds: ReadonlySet<string> = new Set()
): GroupStageProgress {
  const groupIds = new Set(groups.map((group) => group.id));
  const displayableMatches = matches.filter((match) => match.stage === 'group')
    .filter((match) => !match.groupId || groupIds.has(match.groupId))
    .filter((match) => match.pair1Id && match.pair2Id);
  const completedMatches = displayableMatches.filter(isDone).length;
  const groupsWithMissingMatches = groups.filter((group) => {
    if (group.pairIds.length < 2) return false;
    if (ensureArray<string>(group.matchIds).some(id => !displayableMatches.some(m => m.id === id))) return true;
    return !displayableMatches.some((match) => match.groupId === group.id || ensureArray<string>(group.matchIds).includes(match.id));
  });

  const realTeamCount = (group: Group) => ensureArray<string>(group.pairIds).filter((pairId) => !withdrawnPairIds.has(pairId)).length;
  const baseQualifiedPairCount = groups.reduce(
    (sum, group) => sum + Math.min(advancersPerGroup, realTeamCount(group)),
    0
  );
  const maxPossibleQualifiedPairCount = groups.reduce(
    (sum, group) => sum + realTeamCount(group),
    0
  );
  const qualifiedPairCount = targetQualifiedTeams
    ? Math.min(targetQualifiedTeams, maxPossibleQualifiedPairCount)
    : baseQualifiedPairCount;

  return {
    totalMatches: displayableMatches.length,
    completedMatches,
    done: groups.length > 0
      && groupsWithMissingMatches.length === 0
      && displayableMatches.length > 0
      && completedMatches === displayableMatches.length,
    qualifiedPairCount,
  };
}

export function getKnockoutStageGate(
  tournament: Tournament,
  groups: Group[],
  matches: Match[],
  pairs: Pair[],
  advancersPerGroup: number
): StageGate {
  const progress = getGroupStageProgress(
    groups,
    matches,
    advancersPerGroup,
    tournament.settings.qualifiedTeamsCount,
    getWithdrawnPairIds(pairs)
  );
  const tournamentMatches = getDisplayableTournamentMatches(tournament, matches);
  const existingKnockoutMatches = tournamentMatches.some((match) => match.stage !== 'group');
  const existingBracket = !!tournament.knockoutBracket?.slots.length;

  if (tournament.format === 'round_robin') {
    return {
      allowed: false,
      reason: 'This tournament format has no knockout stage. Finish all round-robin group matches to award the final podium.',
      actionLabel: 'Go to Group Stage',
      actionRoute: 'groups',
      progress,
    };
  }

  if (tournament.format === 'single_elimination') {
    return pairs.length >= 2
      ? { allowed: true, progress }
      : {
          allowed: false,
          reason: 'Register at least 2 teams before generating the single-elimination bracket.',
          actionLabel: 'Go to Teams',
          actionRoute: 'registration',
          progress,
        };
  }

  if (groups.length === 0) {
    return {
      allowed: false,
      reason: 'Generate the group stage before opening knockout.',
      actionLabel: 'Go to Group Stage',
      actionRoute: 'groups',
      progress,
    };
  }

  if (!progress.done) {
    return {
      allowed: false,
      reason: `Finish all group matches first (${progress.completedMatches}/${progress.totalMatches} completed).`,
      actionLabel: 'Go to Group Stage',
      actionRoute: 'groups',
      progress,
    };
  }

  if (progress.qualifiedPairCount < 2) {
    return {
      allowed: false,
      reason: 'At least 2 teams must qualify before knockout can be generated.',
      actionLabel: 'Update Setup',
      actionRoute: 'setup',
      progress,
    };
  }

  if (existingBracket || existingKnockoutMatches) {
    return { allowed: true, progress };
  }

  return { allowed: true, progress };
}
