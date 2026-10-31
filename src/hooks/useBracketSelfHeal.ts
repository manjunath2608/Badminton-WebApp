import { useEffect } from 'react';
import { useAuth } from '../components/AuthContext';
import { useSyncStatus } from '../components/FirebaseSyncProvider';
import { useMatchStore } from '../stores/matchStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { healTournamentBrackets } from '../utils/plateBracket';
import { usePermissions } from './usePermissions';

/**
 * Keeps each bracket in step with its match records. The bracket is one JSON blob that every
 * scoring phone rewrites whole, so a phone with an older copy can write back a bracket that lost a
 * winner another phone just recorded (the match records, one per match, stay right). Whenever
 * synced data shows such a gap that stays for a couple of seconds, the healed bracket is written back. The repair is deterministic and
 * only fills in from finished results, so phones that run it together write the same bracket and
 * it settles after one write.
 */
const HEAL_SETTLE_MS = 2500;

export function useBracketSelfHeal(tournamentId?: string) {
  const { canManageKnockout, canEditScores } = usePermissions();
  const { isConfigured } = useAuth();
  const syncStatus = useSyncStatus();
  const tournaments = useTournamentStore((s) => s.tournaments);
  const matches = useMatchStore((s) => s.matches);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const ready = (canManageKnockout || canEditScores) && (!isConfigured || syncStatus === 'synced');

  useEffect(() => {
    if (!ready || !tournamentId || !tournaments[tournamentId]) return;
    const rootId = tournaments[tournamentId].parentTournamentId || tournamentId;
    // Only repair a gap that stays: matches and tournaments sync through separate listeners, so for a
    // moment after a reset (Correct Path) or a result the two can disagree. Wait until nothing has
    // changed for a while, then re-check against the latest state.
    const timer = setTimeout(() => {
      const latestTournaments = useTournamentStore.getState().tournaments;
      const allMatches = Object.values(useMatchStore.getState().matches);
      Object.values(latestTournaments)
        .filter((t) => t.id === rootId || t.parentTournamentId === rootId)
        .forEach((tournament) => {
          const healed = healTournamentBrackets(tournament, allMatches);
          if (healed) updateTournament(tournament.id, healed);
        });
    }, HEAL_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [ready, tournamentId, tournaments, matches, updateTournament]);
}
