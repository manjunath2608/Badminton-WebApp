import type { Group, Match, Tournament } from '../../types';
import { getDisplayableTournamentMatches } from '../../utils/tournamentPlacements';

/**
 * The matches that belong to the tournament's active stages: group matches plus the active knockout
 * (main and plate bracket, else knockout round-robin, else any non-group match). Orphans from an old,
 * reset bracket are left out. Shared by Today and the Share page exports so both count the same matches.
 */
export function getActiveTournamentMatches(tournament: Tournament, groups: Group[], allMatches: Match[]): Match[] {
  const groupIdSet = new Set(groups.map((g) => g.id));
  const groupMatchIdSet = new Set<string>();
  groups.forEach((g) => {
    g.matchIds.forEach((mid) => groupMatchIdSet.add(mid));
  });
  allMatches.forEach((m) => {
    if (m.groupId && groupIdSet.has(m.groupId)) groupMatchIdSet.add(m.id);
  });

  const bracketMatchIdSet = new Set(
    // Main AND plate bracket matches belong to the active knockout stage.
    [...(tournament.knockoutBracket?.slots || []), ...(tournament.plateBracket?.slots || [])]
      .map((slot) => slot.matchId)
      .filter((mid): mid is string => !!mid)
  );
  const knockoutRoundRobinMatchIdSet = new Set(
    allMatches.filter((m) => m.stage === 'knockout_round_robin').map((m) => m.id)
  );
  const knockoutFallbackMatchIdSet = new Set(
    allMatches.filter((m) => m.stage !== 'group').map((m) => m.id)
  );

  const activeKnockoutMatchIdSet =
    bracketMatchIdSet.size > 0
      ? bracketMatchIdSet
      : knockoutRoundRobinMatchIdSet.size > 0
      ? knockoutRoundRobinMatchIdSet
      : knockoutFallbackMatchIdSet;

  const activeMatchIdSet = new Set<string>([
    ...Array.from(groupMatchIdSet),
    ...Array.from(activeKnockoutMatchIdSet),
  ]);

  return getDisplayableTournamentMatches(tournament, allMatches.filter((m) => activeMatchIdSet.has(m.id)));
}
