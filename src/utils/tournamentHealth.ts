import type { BracketSlot, Court, Group, Match, Pair, Tournament } from '../types';

export type TournamentHealthSeverity = 'critical' | 'warning' | 'info';
export type TournamentHealthRepairAction = 'clear_stale_court';

export interface TournamentHealthIssue {
  id: string;
  severity: TournamentHealthSeverity;
  type: string;
  title: string;
  detail: string;
  entityId?: string;
  repairAction?: TournamentHealthRepairAction;
}

export interface TournamentHealthReport {
  issues: TournamentHealthIssue[];
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  repairableCount: number;
  isHealthy: boolean;
}

export interface TournamentHealthInput {
  tournament: Tournament;
  pairs: Pair[];
  matches: Match[];
  groups: Group[];
  courts: Court[];
}

export interface TournamentHealthRepairPlan {
  courtIdsToClear: string[];
}

function issue(issue: TournamentHealthIssue): TournamentHealthIssue {
  return issue;
}

function bracketSlots(tournament: Tournament): BracketSlot[] {
  const slots = tournament.knockoutBracket?.slots;
  return Array.isArray(slots) ? slots : [];
}

export function buildTournamentHealthReport({
  tournament,
  pairs,
  matches,
  groups,
  courts,
}: TournamentHealthInput): TournamentHealthReport {
  const issues: TournamentHealthIssue[] = [];
  const pairById = new Map(pairs.map((pair) => [pair.id, pair]));
  const matchById = new Map(matches.map((match) => [match.id, match]));
  const groupById = new Map(groups.map((group) => [group.id, group]));
  const courtById = new Map(courts.map((court) => [court.id, court]));
  const groupMembership = new Map<string, string[]>();

  groups.forEach((group) => {
    group.pairIds.forEach((pairId) => {
      if (!pairById.has(pairId)) {
        issues.push(issue({
          id: `group-${group.id}-missing-pair-${pairId}`,
          severity: 'critical',
          type: 'group_missing_pair',
          title: 'Group has a missing team',
          detail: `Group ${group.name} references a team that no longer exists.`,
          entityId: group.id,
        }));
        return;
      }
      groupMembership.set(pairId, [...(groupMembership.get(pairId) || []), group.name]);
    });

    group.matchIds.forEach((matchId) => {
      const match = matchById.get(matchId);
      if (!match) {
        issues.push(issue({
          id: `group-${group.id}-missing-match-${matchId}`,
          severity: 'warning',
          type: 'group_missing_match',
          title: 'Group has a missing match',
          detail: `Group ${group.name} still references a match that is not in the schedule.`,
          entityId: group.id,
        }));
      } else if (match.groupId && match.groupId !== group.id) {
        issues.push(issue({
          id: `group-${group.id}-wrong-match-${match.id}`,
          severity: 'warning',
          type: 'group_match_mismatch',
          title: 'Group match points to another group',
          detail: `Match ${match.id} is listed in Group ${group.name}, but its group id points elsewhere.`,
          entityId: match.id,
        }));
      }
    });
  });

  groupMembership.forEach((names, pairId) => {
    if (names.length > 1) {
      issues.push(issue({
        id: `pair-${pairId}-multiple-groups`,
        severity: 'critical',
        type: 'pair_in_multiple_groups',
        title: 'Team appears in multiple groups',
        detail: `${pairById.get(pairId)?.teamName || 'A team'} is assigned to ${names.join(', ')}.`,
        entityId: pairId,
      }));
    }
  });

  matches.forEach((match) => {
    const pair1 = pairById.get(match.pair1Id);
    const pair2 = pairById.get(match.pair2Id);

    if (match.pair1Id === match.pair2Id) {
      issues.push(issue({
        id: `match-${match.id}-same-team`,
        severity: 'critical',
        type: 'match_same_team',
        title: 'Match has the same team twice',
        detail: 'A match cannot be scored while both sides point to the same team.',
        entityId: match.id,
      }));
    }

    if (!pair1 || !pair2) {
      issues.push(issue({
        id: `match-${match.id}-missing-team`,
        severity: 'critical',
        type: 'match_missing_pair',
        title: 'Match has a missing team',
        detail: `Match ${match.id} references ${!pair1 ? match.pair1Id : match.pair2Id}, which is not registered.`,
        entityId: match.id,
      }));
    }

    if (match.stage === 'group') {
      if (!match.groupId || !groupById.has(match.groupId)) {
        issues.push(issue({
          id: `match-${match.id}-missing-group`,
          severity: 'critical',
          type: 'match_missing_group',
          title: 'Group match is detached',
          detail: 'A group-stage match is missing a valid group reference.',
          entityId: match.id,
        }));
      } else {
        const group = groupById.get(match.groupId);
        if (group && !group.matchIds.includes(match.id)) {
          issues.push(issue({
            id: `match-${match.id}-not-listed-in-group`,
            severity: 'warning',
            type: 'match_not_listed_in_group',
            title: 'Match is not listed in its group',
            detail: `Match ${match.id} points to Group ${group.name}, but the group does not list it.`,
            entityId: match.id,
          }));
        }
      }
    }

    if (match.courtId && !courtById.has(match.courtId)) {
      issues.push(issue({
        id: `match-${match.id}-missing-court`,
        severity: 'warning',
        type: 'match_missing_court',
        title: 'Match uses a missing court',
        detail: `Match ${match.id} is assigned to a court that no longer exists.`,
        entityId: match.id,
      }));
    }

    const completedDrawAllowed = match.status === 'completed'
      && match.stage === 'group'
      && !!tournament.settings.allowMatchDraws
      && match.score.isComplete
      && match.score.setsWonByPair1 === match.score.setsWonByPair2;

    if ((match.status === 'completed' || match.status === 'forfeit') && !match.score.winnerId && !completedDrawAllowed) {
      issues.push(issue({
        id: `match-${match.id}-missing-winner`,
        severity: 'warning',
        type: 'completed_match_missing_winner',
        title: 'Completed match has no winner',
        detail: 'Standings and placements may be wrong until the winner is saved.',
        entityId: match.id,
      }));
    }
  });

  courts.forEach((court) => {
    const currentMatch = court.currentMatchId ? matchById.get(court.currentMatchId) : undefined;

    if (court.status === 'in_use' && !court.currentMatchId) {
      issues.push(issue({
        id: `court-${court.id}-in-use-empty`,
        severity: 'warning',
        type: 'court_in_use_without_match',
        title: 'Court is locked without a match',
        detail: `${court.name} is marked in use but has no current match attached.`,
        entityId: court.id,
        repairAction: 'clear_stale_court',
      }));
    }

    if (court.currentMatchId && !currentMatch) {
      issues.push(issue({
        id: `court-${court.id}-missing-current-match`,
        severity: 'warning',
        type: 'court_missing_current_match',
        title: 'Court points to a missing match',
        detail: `${court.name} is locked to a match that no longer exists.`,
        entityId: court.id,
        repairAction: 'clear_stale_court',
      }));
    }

    if (currentMatch && currentMatch.status !== 'in_progress') {
      issues.push(issue({
        id: `court-${court.id}-stale-current-match`,
        severity: 'warning',
        type: 'court_stale_current_match',
        title: 'Court is stuck on a non-live match',
        detail: `${court.name} is still locked to a match with status ${currentMatch.status}.`,
        entityId: court.id,
        repairAction: 'clear_stale_court',
      }));
    }

    if (currentMatch && currentMatch.status === 'in_progress' && currentMatch.courtId !== court.id) {
      issues.push(issue({
        id: `court-${court.id}-match-court-mismatch`,
        severity: 'warning',
        type: 'court_match_mismatch',
        title: 'Court and live match disagree',
        detail: `${court.name} is locked to a live match that is assigned to another court.`,
        entityId: court.id,
      }));
    }
  });

  courts.forEach((court) => {
    const liveMatches = matches.filter((match) => match.courtId === court.id && match.status === 'in_progress');
    if (liveMatches.length > 1) {
      issues.push(issue({
        id: `court-${court.id}-double-booked`,
        severity: 'critical',
        type: 'court_double_booked',
        title: 'Court has multiple live matches',
        detail: `${court.name} has ${liveMatches.length} matches marked in progress.`,
        entityId: court.id,
      }));
    }
  });

  bracketSlots(tournament).forEach((slot) => {
    if (slot.matchId && !matchById.has(slot.matchId)) {
      issues.push(issue({
        id: `slot-${slot.id}-missing-match`,
        severity: 'critical',
        type: 'bracket_missing_match',
        title: 'Bracket slot points to a missing match',
        detail: 'Regenerate or repair the bracket before continuing knockout scoring.',
        entityId: slot.id,
      }));
    }
    [slot.pair1Id, slot.pair2Id].filter(Boolean).forEach((pairId) => {
      if (pairId && !pairById.has(pairId)) {
        issues.push(issue({
          id: `slot-${slot.id}-missing-pair-${pairId}`,
          severity: 'critical',
          type: 'bracket_missing_pair',
          title: 'Bracket slot has a missing team',
          detail: 'A knockout slot references a team that is not registered.',
          entityId: slot.id,
        }));
      }
    });
  });

  if (tournament.status === 'completed' && matches.some((match) => match.status === 'scheduled' || match.status === 'in_progress')) {
    issues.push(issue({
      id: `tournament-${tournament.id}-completed-with-open-matches`,
      severity: 'warning',
      type: 'completed_with_open_matches',
      title: 'Tournament is completed with open matches',
      detail: 'Some matches are still scheduled or live while the tournament is marked completed.',
      entityId: tournament.id,
    }));
  }

  const criticalCount = issues.filter((item) => item.severity === 'critical').length;
  const warningCount = issues.filter((item) => item.severity === 'warning').length;
  const infoCount = issues.filter((item) => item.severity === 'info').length;
  const repairableCount = issues.filter((item) => item.repairAction).length;

  return {
    issues,
    criticalCount,
    warningCount,
    infoCount,
    repairableCount,
    isHealthy: issues.length === 0,
  };
}

export function getTournamentHealthRepairPlan(report: TournamentHealthReport): TournamentHealthRepairPlan {
  return {
    courtIdsToClear: Array.from(new Set(
      report.issues
        .filter((item) => item.repairAction === 'clear_stale_court' && item.entityId)
        .map((item) => item.entityId!)
    )),
  };
}
