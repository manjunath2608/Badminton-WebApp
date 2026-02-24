import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Tournament, TournamentStatus, TournamentSettings, TournamentType } from '../types';

interface TournamentState {
  tournaments: Record<string, Tournament>;
  activeTournamentId: string | null;
  createTournament: (data: { name: string; date: string; venue: string; numberOfCourts: number; settings: TournamentSettings; tournamentType?: TournamentType }) => string;
  updateTournament: (id: string, data: Partial<Tournament>) => void;
  deleteTournament: (id: string) => void;
  setActiveTournament: (id: string | null) => void;
  setTournamentStatus: (id: string, status: TournamentStatus) => void;
  getTournament: (id: string) => Tournament | undefined;
  getActiveTournament: () => Tournament | undefined;
  duplicateTournament: (sourceId: string, newName: string) => string | null;
}

export const useTournamentStore = create<TournamentState>()(
  persist(
    (set, get) => ({
      tournaments: {},
      activeTournamentId: null,

      createTournament: (data) => {
        const id = uuidv4();
        const now = new Date().toISOString();
        const tournament: Tournament = {
          id,
          ...data,
          status: 'setup',
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          tournaments: { ...state.tournaments, [id]: tournament },
          activeTournamentId: id,
        }));
        return id;
      },

      updateTournament: (id, data) => {
        set((state) => {
          const existing = state.tournaments[id];
          if (!existing) return state;
          return {
            tournaments: {
              ...state.tournaments,
              [id]: { ...existing, ...data, updatedAt: new Date().toISOString() },
            },
          };
        });
      },

      deleteTournament: (id) => {
        set((state) => {
          const { [id]: _, ...rest } = state.tournaments;
          return {
            tournaments: rest,
            activeTournamentId: state.activeTournamentId === id ? null : state.activeTournamentId,
          };
        });
      },

      setActiveTournament: (id) => set({ activeTournamentId: id }),

      setTournamentStatus: (id, status) => {
        set((state) => {
          const existing = state.tournaments[id];
          if (!existing) return state;
          return {
            tournaments: {
              ...state.tournaments,
              [id]: { ...existing, status, updatedAt: new Date().toISOString() },
            },
          };
        });
      },

      duplicateTournament: (sourceId, newName) => {
        const source = get().tournaments[sourceId];
        if (!source) return null;
        const id = uuidv4();
        const now = new Date().toISOString();
        const tournament: Tournament = {
          id,
          name: newName,
          date: new Date().toISOString().split('T')[0],
          venue: source.venue,
          numberOfCourts: source.numberOfCourts,
          tournamentType: source.tournamentType,
          settings: { ...source.settings },
          status: 'setup',
          createdAt: now,
          updatedAt: now,
        };
        set((state) => ({
          tournaments: { ...state.tournaments, [id]: tournament },
          activeTournamentId: id,
        }));
        return id;
      },

      getTournament: (id) => get().tournaments[id],
      getActiveTournament: () => {
        const { activeTournamentId, tournaments } = get();
        return activeTournamentId ? tournaments[activeTournamentId] : undefined;
      },
    }),
    { name: 'badminton-tournaments' }
  )
);
