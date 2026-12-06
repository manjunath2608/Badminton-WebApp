import { isUnplayedEarlyFixture } from '../utils/knockoutMaintenance';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Match, MatchScore, MatchStage } from '../types';
import { useCourtStore } from './courtStore';
import { useScoreHistoryStore } from './scoreHistoryStore';
import { buildMatchCommand, type MatchCommandOptions, type MatchCommandResult } from '../services/matchCommands';

function logCommandFailure(result: MatchCommandResult) {
  if (!result.ok) console.error(`[matchStore] ${result.message}`);
}

function warnIfCourtReleaseSkipped(matchId: string, matches: Record<string, Match>, courts: ReturnType<typeof useCourtStore.getState>['courts']) {
  const match = matches[matchId];
  const court = match?.courtId ? courts[match.courtId] : undefined;
  if (court?.currentMatchId && court.currentMatchId !== matchId) {
    console.warn(`[matchStore] Court ${court.id} is occupied by match ${court.currentMatchId}; match ${matchId} was saved without releasing that court.`);
  }
}

function applyCommandPatch(
  setMatches: (updater: (state: MatchState) => Pick<MatchState, 'matches'>) => void,
  patch: Extract<MatchCommandResult, { ok: true }>['patch']
) {
  if (Object.keys(patch.matches).length > 0) {
    setMatches((state) => ({
      matches: { ...state.matches, ...patch.matches },
    }));
  }

  if (Object.keys(patch.courts).length > 0) {
    useCourtStore.setState((state) => ({
      courts: { ...state.courts, ...patch.courts },
    }));
  }

  if (Object.keys(patch.scoreHistoryEvents).length > 0) {
    useScoreHistoryStore.setState((state) => ({
      events: { ...state.events, ...patch.scoreHistoryEvents },
    }));
  }
}

interface MatchState {
  matches: Record<string, Match>;
  addMatch: (match: Match) => void;
  addMatches: (matches: Match[]) => void;
  updateMatchScore: (id: string, score: MatchScore) => void;
  setMatchStatus: (id: string, status: Match['status']) => void;
  assignCourt: (matchId: string, courtId: string) => void;
  startMatch: (id: string, options?: MatchCommandOptions, earlyFixture?: Match) => MatchCommandResult;
  /** Puts a live match with no result back to scheduled (started by mistake) and frees its court. */
  unstartMatch: (id: string, options?: MatchCommandOptions) => MatchCommandResult;
  /** Saves the sets played so far; the match stays in progress and is not a result yet. */
  saveMatchProgress: (id: string, score: MatchScore, options?: MatchCommandOptions) => MatchCommandResult;
  completeMatch: (id: string, score: MatchScore, options?: MatchCommandOptions) => MatchCommandResult;
  /** Score History undo: back to an earlier status and score, keeping the court and the history log in step. */
  restoreMatch: (id: string, status: Match['status'], score: MatchScore, options?: MatchCommandOptions & { description?: string }) => MatchCommandResult;
  forfeitMatch: (id: string, winnerId: string, setsToWin?: number, pointsPerSet?: number, options?: MatchCommandOptions) => MatchCommandResult;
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
          // Only a match that has not started can be moved to a court. Callers (the knockout dispatcher on
          // every phone, Live, the court sheet) work from a snapshot, so a plan can arrive after another
          // phone started or finished the match: that match keeps the court it is on or was played on.
          if (existing.status !== 'scheduled') return state;
          if (existing.courtId === courtId) return state;
          return {
            matches: {
              ...state.matches,
              [matchId]: { ...existing, courtId },
            },
          };
        });
      },

      startMatch: (id, options = {}, earlyFixture) => {
        const matches = get().matches;
        const existing = matches[id];
        // Materialize a projection only if the start succeeds. A newer live result wins.
        const useProjection = earlyFixture?.id === id && !!earlyFixture.earlyGroupIds && (!existing || isUnplayedEarlyFixture(existing));
        const result = buildMatchCommand({
          matches: useProjection ? { ...matches, [id]: earlyFixture } : matches,
          courts: useCourtStore.getState().courts,
          now: options.now || new Date().toISOString(),
          createEventId: () => options.eventId || uuidv4(),
        }, {
          type: 'start',
          matchId: id,
          expectedRevision: options.expectedRevision,
        });
        logCommandFailure(result);
        if (result.ok) applyCommandPatch(set, result.patch);
        return result;
      },

      unstartMatch: (id, options = {}) => {
        const result = buildMatchCommand({
          matches: get().matches,
          courts: useCourtStore.getState().courts,
          now: options.now || new Date().toISOString(),
          createEventId: () => options.eventId || uuidv4(),
        }, {
          type: 'unstart',
          matchId: id,
          expectedRevision: options.expectedRevision,
        });
        logCommandFailure(result);
        if (result.ok) applyCommandPatch(set, result.patch);
        return result;
      },

      saveMatchProgress: (id, score, options = {}) => {
        const result = buildMatchCommand({
          matches: get().matches,
          courts: useCourtStore.getState().courts,
          now: options.now || new Date().toISOString(),
          createEventId: () => options.eventId || uuidv4(),
        }, {
          type: 'progress',
          matchId: id,
          score,
          expectedRevision: options.expectedRevision,
        });
        logCommandFailure(result);
        if (result.ok) applyCommandPatch(set, result.patch);
        return result;
      },

      completeMatch: (id, score, options = {}) => {
        const matches = get().matches;
        const courts = useCourtStore.getState().courts;
        const result = buildMatchCommand({
          matches,
          courts,
          now: options.now || new Date().toISOString(),
          createEventId: () => options.eventId || uuidv4(),
        }, {
          type: 'complete',
          matchId: id,
          score,
          expectedRevision: options.expectedRevision,
        });
        logCommandFailure(result);
        if (result.ok) warnIfCourtReleaseSkipped(id, matches, courts);
        if (result.ok) applyCommandPatch(set, result.patch);
        return result;
      },

      restoreMatch: (id, status, score, options = {}) => {
        const result = buildMatchCommand({
          matches: get().matches,
          courts: useCourtStore.getState().courts,
          now: options.now || new Date().toISOString(),
          createEventId: () => options.eventId || uuidv4(),
        }, {
          type: 'restore',
          matchId: id,
          status,
          score,
          description: options.description,
          expectedRevision: options.expectedRevision,
        });
        logCommandFailure(result);
        if (result.ok) applyCommandPatch(set, result.patch);
        return result;
      },

      forfeitMatch: (id, winnerId, setsToWin = 2, pointsPerSet = 21, options = {}) => {
        const matches = get().matches;
        const courts = useCourtStore.getState().courts;
        const result = buildMatchCommand({
          matches,
          courts,
          now: options.now || new Date().toISOString(),
          createEventId: () => options.eventId || uuidv4(),
        }, {
          type: 'forfeit',
          matchId: id,
          winnerId,
          setsToWin,
          pointsPerSet,
          expectedRevision: options.expectedRevision,
        });
        logCommandFailure(result);
        if (result.ok) warnIfCourtReleaseSkipped(id, matches, courts);
        if (result.ok) applyCommandPatch(set, result.patch);
        return result;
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
