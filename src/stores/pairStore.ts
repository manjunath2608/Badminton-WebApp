import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Pair, Player, SkillLevel } from '../types';

interface PairState {
  pairs: Record<string, Pair>;
  addPair: (data: { teamName: string; player1: Omit<Player, 'id'>; player2: Omit<Player, 'id'>; tournamentId: string; skillLevel?: SkillLevel }) => string;
  updatePair: (id: string, data: Partial<Pair>) => void;
  deletePair: (id: string) => void;
  setSeeding: (id: string, seeding: number) => void;
  bulkSetSeeding: (seedingMap: Record<string, number>) => void;
  setPairCheckIn: (id: string, checkedIn: boolean) => void;
  bulkSetCheckIn: (tournamentId: string, checkedIn: boolean) => void;
  getPairsByTournament: (tournamentId: string) => Pair[];
  getPair: (id: string) => Pair | undefined;
  deactivatePair: (id: string) => void;
  deletePairsByTournament: (tournamentId: string) => void;
}

export const usePairStore = create<PairState>()(
  persist(
    (set, get) => ({
      pairs: {},

      addPair: (data) => {
        const id = uuidv4();
        const pair: Pair = {
          id,
          teamName: data.teamName,
          player1: { id: uuidv4(), ...data.player1 },
          player2: { id: uuidv4(), ...data.player2 },
          ...(data.skillLevel ? { skillLevel: data.skillLevel } : {}),
          tournamentId: data.tournamentId,
          isActive: true,
          checkedIn: false,
          createdAt: new Date().toISOString(),
        };
        set((state) => ({
          pairs: { ...state.pairs, [id]: pair },
        }));
        return id;
      },

      updatePair: (id, data) => {
        set((state) => {
          const existing = state.pairs[id];
          if (!existing) return state;
          return {
            pairs: { ...state.pairs, [id]: { ...existing, ...data } },
          };
        });
      },

      deletePair: (id) => {
        set((state) => {
          const { [id]: _, ...rest } = state.pairs;
          return { pairs: rest };
        });
      },

      setSeeding: (id, seeding) => {
        set((state) => {
          const existing = state.pairs[id];
          if (!existing) return state;
          return {
            pairs: { ...state.pairs, [id]: { ...existing, seeding } },
          };
        });
      },

      bulkSetSeeding: (seedingMap) => {
        set((state) => {
          const updated = { ...state.pairs };
          Object.entries(seedingMap).forEach(([id, seeding]) => {
            if (updated[id]) {
              updated[id] = { ...updated[id], seeding };
            }
          });
          return { pairs: updated };
        });
      },

      setPairCheckIn: (id, checkedIn) => {
        set((state) => {
          const existing = state.pairs[id];
          if (!existing) return state;
          return {
            pairs: {
              ...state.pairs,
              [id]: {
                ...existing,
                checkedIn,
                checkedInAt: checkedIn ? new Date().toISOString() : undefined,
              },
            },
          };
        });
      },

      bulkSetCheckIn: (tournamentId, checkedIn) => {
        set((state) => {
          const updated = { ...state.pairs };
          Object.values(updated).forEach((pair) => {
            if (pair.tournamentId === tournamentId && pair.isActive) {
              updated[pair.id] = {
                ...pair,
                checkedIn,
                checkedInAt: checkedIn ? new Date().toISOString() : undefined,
              };
            }
          });
          return { pairs: updated };
        });
      },

      getPairsByTournament: (tournamentId) => {
        return Object.values(get().pairs)
          .filter((p) => p.tournamentId === tournamentId && p.isActive)
          .sort((a, b) => (a.seeding || 999) - (b.seeding || 999));
      },

      getPair: (id) => get().pairs[id],

      deactivatePair: (id) => {
        set((state) => {
          const existing = state.pairs[id];
          if (!existing) return state;
          return {
            pairs: { ...state.pairs, [id]: { ...existing, isActive: false } },
          };
        });
      },

      deletePairsByTournament: (tournamentId) => {
        set((state) => {
          const updated: Record<string, Pair> = {};
          Object.values(state.pairs).forEach((p) => {
            if (p.tournamentId !== tournamentId) updated[p.id] = p;
          });
          return { pairs: updated };
        });
      },
    }),
    { name: 'badminton-pairs' }
  )
);
