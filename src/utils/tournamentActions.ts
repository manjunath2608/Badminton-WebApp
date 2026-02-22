import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useAnnouncementStore } from '../stores/announcementStore';

export function deleteTournamentCascade(tournamentId: string): void {
  // Delete all related data first, then the tournament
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

  // Finally delete the tournament itself
  useTournamentStore.getState().deleteTournament(tournamentId);
}
