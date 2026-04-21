import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useAnnouncementStore } from '../stores/announcementStore';

/** Delete a single tournament and all its data (matches, groups, courts, pairs, etc.) */
function deleteSingleTournament(tournamentId: string): void {
  useMatchStore.getState().deleteMatchesByTournament(tournamentId);
  useGroupStore.getState().deleteGroupsByTournament(tournamentId);
  useCourtStore.getState().deleteCourtsByTournament(tournamentId);
  usePairStore.getState().deletePairsByTournament(tournamentId);
  useScoreHistoryStore.getState().deleteEventsByTournament(tournamentId);
  useAnnouncementStore.getState().deleteAnnouncementsByTournament(tournamentId);

  // Remove bracket data from localStorage
  try {
    localStorage.removeItem(`badminton-bracket-${tournamentId}`);
  } catch {
    // Ignore localStorage errors
  }

  useTournamentStore.getState().deleteTournament(tournamentId);
}

export function deleteTournamentCascade(tournamentId: string): void {
  const tournament = useTournamentStore.getState().getTournament(tournamentId);

  // If this is a parent with Tourny Style children, delete all children first
  if (tournament?.childTournamentIds?.length) {
    for (const childId of tournament.childTournamentIds) {
      deleteSingleTournament(childId);
    }
  }

  // Delete the tournament itself
  deleteSingleTournament(tournamentId);
}
