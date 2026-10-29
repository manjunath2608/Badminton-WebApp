import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Court, CourtStatus } from '../types';
import { buildMatchCommand, type MatchCommandResult } from '../services/matchCommands';

interface CourtState {
  courts: Record<string, Court>;
  createCourts: (tournamentId: string, count: number, names?: string[]) => Court[];
  updateCourtName: (id: string, name: string) => void;
  updateCourtStatus: (id: string, status: CourtStatus) => void;
  assignMatchToCourt: (courtId: string, matchId: string) => void;
  releaseCourtFromMatch: (courtId: string, matchId?: string) => MatchCommandResult;
  clearStaleCourtAssignment: (courtId: string) => void;
  getCourt: (id: string) => Court | undefined;
  getCourtsByTournament: (tournamentId: string) => Court[];
  getAvailableCourts: (tournamentId: string) => Court[];
  deleteCourtsByTournament: (tournamentId: string) => void;
  deleteCourt: (id: string) => void;
}

export const useCourtStore = create<CourtState>()(
  persist(
    (set, get) => ({
      courts: {},

      createCourts: (tournamentId, count, names) => {
        const newCourts: Court[] = [];
        for (let i = 1; i <= count; i++) {
          const customName = names && names[i - 1] ? names[i - 1] : undefined;
          newCourts.push({
            id: uuidv4(),
            tournamentId,
            name: customName || `Court ${i}`,
            status: 'available',
            matchesPlayed: 0,
          });
        }
        set((state) => {
          const updated = { ...state.courts };
          newCourts.forEach((c) => {
            updated[c.id] = c;
          });
          return { courts: updated };
        });
        return newCourts;
      },

      updateCourtName: (id, name) => {
        set((state) => {
          const existing = state.courts[id];
          if (!existing) return state;
          return {
            courts: {
              ...state.courts,
              [id]: { ...existing, name },
            },
          };
        });
      },

      updateCourtStatus: (id, status) => {
        set((state) => {
          const existing = state.courts[id];
          if (!existing) return state;
          // Guard: don't allow silent transition out of 'in_use' that strands a match.
          // Caller must release the court first (via releaseCourtFromMatch or complete the match).
          if (existing.status === 'in_use' && status !== 'in_use' && existing.currentMatchId) {
            console.warn(`[courtStore] Refusing to change court ${id} from in_use to ${status}: active match ${existing.currentMatchId}. Release the court first.`);
            return state;
          }
          return {
            courts: {
              ...state.courts,
              [id]: { ...existing, status, currentMatchId: status === 'available' ? undefined : existing.currentMatchId },
            },
          };
        });
      },

      assignMatchToCourt: (courtId, matchId) => {
        set((state) => {
          const existing = state.courts[courtId];
          if (!existing) return state;
          if (existing.status === 'in_use' && existing.currentMatchId && existing.currentMatchId !== matchId) {
            console.warn(`[courtStore] Refusing to assign match ${matchId} to occupied court ${courtId}: active match ${existing.currentMatchId}.`);
            return state;
          }
          return {
            courts: {
              ...state.courts,
              [courtId]: { ...existing, status: 'in_use', currentMatchId: matchId },
            },
          };
        });
      },

      releaseCourtFromMatch: (courtId, matchId) => {
        const result = buildMatchCommand({
          matches: {},
          courts: get().courts,
          now: new Date().toISOString(),
          createEventId: () => uuidv4(),
        }, {
          type: 'release-court',
          courtId,
          matchId,
        });

        if (!result.ok) {
          console.warn(`[courtStore] ${result.message}`);
          return result;
        }

        if (Object.keys(result.patch.courts).length > 0) {
          set((state) => ({
            courts: {
              ...state.courts,
              ...result.patch.courts,
            },
          }));
        }
        return result;
      },

      clearStaleCourtAssignment: (courtId) => {
        set((state) => {
          const existing = state.courts[courtId];
          if (!existing) return state;
          if (existing.status !== 'in_use' && !existing.currentMatchId) return state;
          return {
            courts: {
              ...state.courts,
              [courtId]: {
                ...existing,
                status: 'available',
                currentMatchId: undefined,
              },
            },
          };
        });
      },

      getCourt: (id) => get().courts[id],

      getCourtsByTournament: (tournamentId) =>
        Object.values(get().courts)
          .filter((c) => c.tournamentId === tournamentId)
          .sort((a, b) => a.name.localeCompare(b.name)),

      getAvailableCourts: (tournamentId) =>
        Object.values(get().courts).filter(
          (c) => c.tournamentId === tournamentId && c.status === 'available'
        ),

      deleteCourt: (id) => {
        set((state) => {
          if (!state.courts[id]) return state;
          const updated = { ...state.courts };
          delete updated[id];
          return { courts: updated };
        });
      },

      deleteCourtsByTournament: (tournamentId) => {
        set((state) => {
          const updated: Record<string, Court> = {};
          Object.values(state.courts).forEach((c) => {
            if (c.tournamentId !== tournamentId) updated[c.id] = c;
          });
          return { courts: updated };
        });
      },
    }),
    { name: 'badminton-courts' }
  )
);
