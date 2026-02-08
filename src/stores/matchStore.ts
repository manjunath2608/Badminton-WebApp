import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Match, MatchStatus, MatchScore, SetScore, MatchStage } from '../types';

interface MatchState {
  matches: Record<string, Match>;
  addMatch: (match: Match) => void;
  addMatches: (matches: Match[]) => void;
  updateMatchScore: (id: string, score: MatchScore) => void;
  setMatchStatus: (id: string, status: MatchStatus) => void;
  assignCourt: (matchId: string, courtId: string) => void;
  startMatch: (id: string) => void;
  completeMatch: (id: string, score: MatchScore) => void;
  forfeitMatch: (id: string, winnerId: string, setsToWin?: number) => void;
  getMatch: (id: string) => Match | undefined;
  getMatchesByTournament: (tournamentId: string) => Match[];
  getMatchesByGroup: (groupId: string) => Match[];
  getMatchesByStage: (tournamentId: string, stage: MatchStage) => Match[];
  getMatchesByCourt: (courtId: string) => Match[];
  getUpcomingMatches: (tournamentId: string, limit?: number) => Match[];
  getRecentResults: (tournamentId: string, limit?: number) => Match[];
  deleteMatchesByTournament: (tournamentId: string) => void;
}

export const useMatchStore = create<MatchState>()(
  persist(
    (set, get) => ({
      matches: {},

      addMatch: (match) => {
        if (match.pair1Id && match.pair2Id && match.pair1Id === match.pair2Id) {
          console.error('Cannot create match: pair1 and pair2 are the same');
          return;
        }
        set((state) => ({
          matches: { ...state.matches, [match.id]: match },
        }));
      },

      addMatches: (matches) => {
        set((state) => {
          const updated = { ...state.matches };
          matches.forEach((m) => {
            updated[m.id] = m;
          });
          return { matches: updated };
        });
      },

      updateMatchScore: (id, score) => {
        set((state) => {
          const existing = state.matches[id];
          if (!existing) return state;
          return {
            matches: {
              ...state.matches,
              [id]: { ...existing, score },
            },
          };
        });
      },

      setMatchStatus: (id, status) => {
        set((state) => {
          const existing = state.matches[id];
          if (!existing) return state;
          return {
            matches: {
              ...state.matches,
              [id]: { ...existing, status },
            },
          };
        });
      },

      assignCourt: (matchId, courtId) => {
        set((state) => {
          const existing = state.matches[matchId];
          if (!existing) return state;
          return {
            matches: {
              ...state.matches,
              [matchId]: { ...existing, courtId },
            },
          };
        });
      },

      startMatch: (id) => {
        set((state) => {
          const existing = state.matches[id];
          if (!existing) return state;
          return {
            matches: {
              ...state.matches,
              [id]: { ...existing, status: 'in_progress', startedAt: new Date().toISOString() },
            },
          };
        });
      },

      completeMatch: (id, score) => {
        set((state) => {
          const existing = state.matches[id];
          if (!existing) return state;
          return {
            matches: {
              ...state.matches,
              [id]: { ...existing, score, status: 'completed', completedAt: new Date().toISOString() },
            },
          };
        });
      },

      forfeitMatch: (id, winnerId, setsToWin = 2) => {
        set((state) => {
          const existing = state.matches[id];
          if (!existing) return state;
          const score: MatchScore = {
            sets: [],
            setsWonByPair1: winnerId === existing.pair1Id ? setsToWin : 0,
            setsWonByPair2: winnerId === existing.pair2Id ? setsToWin : 0,
            totalPointsPair1: 0,
            totalPointsPair2: 0,
            winnerId,
            isComplete: true,
          };
          return {
            matches: {
              ...state.matches,
              [id]: { ...existing, score, status: 'forfeit', completedAt: new Date().toISOString() },
            },
          };
        });
      },

      getMatch: (id) => get().matches[id],

      getMatchesByTournament: (tournamentId) =>
        Object.values(get().matches).filter((m) => m.tournamentId === tournamentId),

      getMatchesByGroup: (groupId) =>
        Object.values(get().matches).filter((m) => m.groupId === groupId),

      getMatchesByStage: (tournamentId, stage) =>
        Object.values(get().matches).filter((m) => m.tournamentId === tournamentId && m.stage === stage),

      getMatchesByCourt: (courtId) =>
        Object.values(get().matches).filter((m) => m.courtId === courtId),

      getUpcomingMatches: (tournamentId, limit = 5) =>
        Object.values(get().matches)
          .filter((m) => m.tournamentId === tournamentId && (m.status === 'scheduled' || m.status === 'in_progress'))
          .sort((a, b) => (a.round || 0) - (b.round || 0))
          .slice(0, limit),

      getRecentResults: (tournamentId, limit = 10) =>
        Object.values(get().matches)
          .filter((m) => m.tournamentId === tournamentId && (m.status === 'completed' || m.status === 'forfeit'))
          .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))
          .slice(0, limit),

      deleteMatchesByTournament: (tournamentId) => {
        set((state) => {
          const updated: Record<string, Match> = {};
          Object.values(state.matches).forEach((m) => {
            if (m.tournamentId !== tournamentId) updated[m.id] = m;
          });
          return { matches: updated };
        });
      },
    }),
    { name: 'badminton-matches' }
  )
);
