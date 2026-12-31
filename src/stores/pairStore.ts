import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Pair, PaymentStatus, Player, SkillLevel } from '../types';
import { getActivePairsForTournament } from '../utils/pairs';
import { canonicalPlayerName } from '../utils/playerName';

function pairHasChanges(pair: Pair, data: Partial<Pair>) {
  return Object.entries(data).some(([key, value]) => !Object.is(pair[key as keyof Pair], value));
}

export interface AddPairInput {
  teamName: string;
  player1: Omit<Player, 'id'>;
  player2: Omit<Player, 'id'>;
  tournamentId: string;
  skillLevel?: SkillLevel;
  /**
   * Deterministic id (auto-accepted registrations use the request id). Two devices adding the
   * same request therefore write the same record instead of creating duplicates. An existing
   * pair with this id is left untouched.
   */
  id?: string;
  createdAt?: string;
  paymentStatus?: PaymentStatus;
  paymentConfirmed?: boolean;
  /** Original category when an organizer approved the team into a different one. */
  requestedCategoryId?: string;
  /** Set when the team was formed by pairing two solo registrations. */
  pairedFromSolo?: boolean;
}

interface PairState {
  pairs: Record<string, Pair>;
  addPair: (data: AddPairInput) => string;
  updatePair: (id: string, data: Partial<Pair>) => void;
  deletePair: (id: string) => void;
  setSeeding: (id: string, seeding: number) => void;
  bulkSetSeeding: (seedingMap: Record<string, number>) => void;
  setPairCheckIn: (id: string, checkedIn: boolean) => void;
  /** Organizer action: 'paid' marks the payment confirmed, 'unpaid' clears it. */
  setPairPayment: (id: string, status: PaymentStatus) => void;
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
        const id = data.id || uuidv4();
        if (data.id && get().pairs[id]) return id;
        const pair: Pair = {
          id,
          teamName: data.teamName,
          player1: { id: data.id ? `${id}-p1` : uuidv4(), ...data.player1, name: canonicalPlayerName(data.player1.name) },
          player2: { id: data.id ? `${id}-p2` : uuidv4(), ...data.player2, name: canonicalPlayerName(data.player2.name) },
          ...(data.skillLevel ? { skillLevel: data.skillLevel } : {}),
          ...(data.paymentStatus ? { paymentStatus: data.paymentStatus } : {}),
          ...(data.paymentStatus === 'paid' && data.paymentConfirmed ? { paymentConfirmed: true } : {}),
          tournamentId: data.tournamentId,
          ...(data.requestedCategoryId ? { requestedCategoryId: data.requestedCategoryId } : {}),
          ...(data.pairedFromSolo ? { pairedFromSolo: true } : {}),
          isActive: true,
          checkedIn: false,
          createdAt: data.createdAt || new Date().toISOString(),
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
          if (!pairHasChanges(existing, data)) return state;
          const nextPair = {
            ...existing,
            ...data,
            ...(data.player1
              ? { player1: { ...data.player1, name: canonicalPlayerName(data.player1.name) } }
              : {}),
            ...(data.player2
              ? { player2: { ...data.player2, name: canonicalPlayerName(data.player2.name) } }
              : {}),
          };
          return {
            pairs: { ...state.pairs, [id]: nextPair },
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
          if (existing.seeding === seeding) return state;
          return {
            pairs: { ...state.pairs, [id]: { ...existing, seeding } },
          };
        });
      },

      bulkSetSeeding: (seedingMap) => {
        set((state) => {
          let updated: Record<string, Pair> | undefined;
          Object.entries(seedingMap).forEach(([id, seeding]) => {
            const pair = state.pairs[id];
            if (pair && pair.seeding !== seeding) {
              updated ??= { ...state.pairs };
              updated[id] = { ...pair, seeding };
            }
          });
          if (!updated) return state;
          return { pairs: updated };
        });
      },

      setPairCheckIn: (id, checkedIn) => {
        set((state) => {
          const existing = state.pairs[id];
          if (!existing) return state;
          if (existing.checkedIn === checkedIn) return state;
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

      setPairPayment: (id, status) => {
        set((state) => {
          const existing = state.pairs[id];
          if (!existing) return state;
          const confirmed = status === 'paid';
          if (existing.paymentStatus === status && !!existing.paymentConfirmed === confirmed) return state;
          return {
            pairs: {
              ...state.pairs,
              [id]: { ...existing, paymentStatus: status, paymentConfirmed: confirmed },
            },
          };
        });
      },

      bulkSetCheckIn: (tournamentId, checkedIn) => {
        set((state) => {
          let updated: Record<string, Pair> | undefined;
          Object.values(state.pairs).forEach((pair) => {
            if (pair.tournamentId === tournamentId && pair.isActive && pair.checkedIn !== checkedIn) {
              updated ??= { ...state.pairs };
              updated[pair.id] = {
                ...pair,
                checkedIn,
                checkedInAt: checkedIn ? new Date().toISOString() : undefined,
              };
            }
          });
          if (!updated) return state;
          return { pairs: updated };
        });
      },

      getPairsByTournament: (tournamentId) => {
        return getActivePairsForTournament(get().pairs, tournamentId);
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
