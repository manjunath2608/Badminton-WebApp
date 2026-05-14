import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Match, MatchStatus, MatchScore, SetScore, MatchStage } from '../types';
import { useCourtStore } from './courtStore';
import { useScoreHistoryStore } from './scoreHistoryStore';

function isTerminalStatus(status: MatchStatus) {
  return status === 'completed' || status === 'forfeit' || status === 'cancelled';
}

function hasValidWinner(match: Match, score: MatchScore) {
  return !score.winnerId || score.winnerId === match.pair1Id || score.winnerId === match.pair2Id;
}

function recordScoreEvent(
  match: Match,
  newScore: MatchScore,
  newStatus: MatchStatus,
  type: 'score_update' | 'match_complete' | 'match_start' | 'match_forfeit',
  description: string,
  timestamp: string
) {
  useScoreHistoryStore.getState().addEvent({
    id: uuidv4(),
    matchId: match.id,
    tournamentId: match.tournamentId,
    timestamp,
    type,
    previousScore: match.score,
    newScore,
    previousStatus: match.status,
    newStatus,
    description,
  });
}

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
  scheduleMatches: (updates: Array<{ matchId: string; courtId: string; scheduledTime: string }>) => void;
  getMatch: (id: string) => Match | undefined;
  getMatchesByTournament: (tournamentId: string) => Match[];
  getMatchesByGroup: (groupId: string) => Match[];
  getMatchesByStage: (tournamentId: string, stage: MatchStage) => Match[];
  getMatchesByCourt: (courtId: string) => Match[];
  getUpcomingMatches: (tournamentId: string, limit?: number) => Match[];
  getRecentResults: (tournamentId: string, limit?: number) => Match[];
  deleteMatchesByIds: (ids: string[]) => void;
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
            if (m.pair1Id && m.pair2Id && m.pair1Id === m.pair2Id) {
              console.error('Cannot create match: pair1 and pair2 are the same');
              return;
            }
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
        let courtToAssign: string | undefined;
        let matchIdForCourt: string | undefined;
        let historyEvent: { match: Match; timestamp: string } | undefined;
        set((state) => {
          const existing = state.matches[id];
          if (!existing) return state;
          if (existing.status === 'in_progress' || isTerminalStatus(existing.status)) return state;
          if (existing.courtId) {
            courtToAssign = existing.courtId;
            matchIdForCourt = id;
          }
          const timestamp = new Date().toISOString();
          historyEvent = { match: existing, timestamp };
          return {
            matches: {
              ...state.matches,
              [id]: { ...existing, status: 'in_progress', startedAt: timestamp },
            },
          };
        });
        if (historyEvent) {
          recordScoreEvent(
            historyEvent.match,
            historyEvent.match.score,
            'in_progress',
            'match_start',
            'Match started',
            historyEvent.timestamp
          );
        }
        if (courtToAssign && matchIdForCourt) {
          useCourtStore.getState().assignMatchToCourt(courtToAssign, matchIdForCourt);
        }
      },

      completeMatch: (id, score) => {
        let courtToRelease: string | undefined;
        let historyEvent: { match: Match; score: MatchScore; timestamp: string; type: 'score_update' | 'match_complete' } | undefined;
        set((state) => {
          const existing = state.matches[id];
          if (!existing) return state;
          if (existing.status === 'forfeit' || existing.status === 'cancelled') return state;
          if (!hasValidWinner(existing, score)) {
            console.error('Cannot complete match: winner is not part of the match');
            return state;
          }
          if (existing.courtId) courtToRelease = existing.courtId;
          const timestamp = new Date().toISOString();
          historyEvent = {
            match: existing,
            score,
            timestamp,
            type: existing.status === 'completed' ? 'score_update' : 'match_complete',
          };
          return {
            matches: {
              ...state.matches,
              [id]: { ...existing, score, status: 'completed', completedAt: timestamp },
            },
          };
        });
        if (historyEvent) {
          recordScoreEvent(
            historyEvent.match,
            historyEvent.score,
            'completed',
            historyEvent.type,
            historyEvent.type === 'score_update' ? 'Score edited' : 'Match completed',
            historyEvent.timestamp
          );
        }
        if (courtToRelease) {
          useCourtStore.getState().releaseCourtFromMatch(courtToRelease, id);
        }
      },

      forfeitMatch: (id, winnerId, setsToWin = 2) => {
        let courtToRelease: string | undefined;
        let historyEvent: { match: Match; score: MatchScore; timestamp: string } | undefined;
        set((state) => {
          const existing = state.matches[id];
          if (!existing) return state;
          if (isTerminalStatus(existing.status)) return state;
          if (winnerId !== existing.pair1Id && winnerId !== existing.pair2Id) {
            console.error('Cannot forfeit match: winner is not part of the match');
            return state;
          }
          if (existing.courtId) courtToRelease = existing.courtId;
          // Walkover: record as 21-0 sets so standings/points tally correctly
          const sets: SetScore[] = [];
          for (let i = 0; i < setsToWin; i++) {
            sets.push({
              pair1Points: winnerId === existing.pair1Id ? 21 : 0,
              pair2Points: winnerId === existing.pair2Id ? 21 : 0,
              isComplete: true,
              winnerId,
            });
          }
          const totalP1 = sets.reduce((s, x) => s + x.pair1Points, 0);
          const totalP2 = sets.reduce((s, x) => s + x.pair2Points, 0);
          const score: MatchScore = {
            sets,
            setsWonByPair1: winnerId === existing.pair1Id ? setsToWin : 0,
            setsWonByPair2: winnerId === existing.pair2Id ? setsToWin : 0,
            totalPointsPair1: totalP1,
            totalPointsPair2: totalP2,
            winnerId,
            isComplete: true,
          };
          const timestamp = new Date().toISOString();
          historyEvent = { match: existing, score, timestamp };
          return {
            matches: {
              ...state.matches,
              [id]: { ...existing, score, status: 'forfeit', completedAt: timestamp },
            },
          };
        });
        if (historyEvent) {
          recordScoreEvent(
            historyEvent.match,
            historyEvent.score,
            'forfeit',
            'match_forfeit',
            'Match forfeited',
            historyEvent.timestamp
          );
        }
        if (courtToRelease) {
          useCourtStore.getState().releaseCourtFromMatch(courtToRelease, id);
        }
      },

      scheduleMatches: (updates) => {
        set((state) => {
          const nextMatches = { ...state.matches };
          updates.forEach(({ matchId, courtId, scheduledTime }) => {
            const existing = nextMatches[matchId];
            if (!existing || existing.status !== 'scheduled') return;
            nextMatches[matchId] = {
              ...existing,
              courtId,
              scheduledTime,
            };
          });
          return { matches: nextMatches };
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
          .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0))
          .slice(0, limit),

      getRecentResults: (tournamentId, limit = 10) =>
        Object.values(get().matches)
          .filter((m) => m.tournamentId === tournamentId && (m.status === 'completed' || m.status === 'forfeit'))
          .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))
          .slice(0, limit),

      deleteMatchesByIds: (ids) => {
        const idsToDelete = new Set(ids);
        set((state) => {
          const updated: Record<string, Match> = {};
          Object.values(state.matches).forEach((m) => {
            if (!idsToDelete.has(m.id)) updated[m.id] = m;
          });
          return { matches: updated };
        });
      },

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
