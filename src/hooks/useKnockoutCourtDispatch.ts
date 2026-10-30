import { useEffect } from 'react';
import { useAuth } from '../components/AuthContext';
import { useSyncStatus } from '../components/FirebaseSyncProvider';
import { useCourtStore } from '../stores/courtStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { bracketPositions, planKnockoutCourtAssignments } from '../utils/courtQueue';
import { usePermissions } from './usePermissions';

/**
 * Puts knockout matches on courts automatically: as soon as a court has nothing left to play (its
 * group is done, or its last knockout match finished), the next ready knockout match of that
 * category gets it. Runs on every phone that can score, for the event and each of its categories,
 * once synced data is in (never on a stale local cache). The plan is deterministic, so phones that
 * run it at the same time write the same courts.
 */
export function useKnockoutCourtDispatch(tournamentId?: string) {
  const { canManageCourts, canEditScores } = usePermissions();
  const { isConfigured } = useAuth();
  const syncStatus = useSyncStatus();
  const tournaments = useTournamentStore((s) => s.tournaments);
  const matches = useMatchStore((s) => s.matches);
  const assignCourt = useMatchStore((s) => s.assignCourt);
  const courts = useCourtStore((s) => s.courts);
  const groups = useGroupStore((s) => s.groups);
  const ready = (canManageCourts || canEditScores) && (!isConfigured || syncStatus === 'synced');

  useEffect(() => {
    if (!ready || !tournamentId || !tournaments[tournamentId]) return;
    const rootId = tournaments[tournamentId].parentTournamentId || tournamentId;
    const scope = Object.values(tournaments).filter((t) => t.id === rootId || t.parentTournamentId === rootId);
    const allMatches = Object.values(matches);
    const allCourts = Object.values(courts);
    const allGroups = Object.values(groups);
    scope.forEach((tournament) => {
      const own = allMatches.filter((m) => m.tournamentId === tournament.id);
      if (!own.some((m) => m.stage !== 'group')) return;
      const plan = planKnockoutCourtAssignments(
        own,
        allCourts.filter((c) => c.tournamentId === tournament.id),
        allGroups.filter((g) => g.tournamentId === tournament.id),
        bracketPositions([tournament]),
      );
      plan.forEach(({ matchId, courtId }) => assignCourt(matchId, courtId));
    });
  }, [ready, tournamentId, tournaments, matches, courts, groups, assignCourt]);
}
