import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { ScoreChangeEvent } from '../types';

interface ScoreHistoryState {
  events: Record<string, ScoreChangeEvent>;
  addEvent: (event: ScoreChangeEvent) => void;
  getEventsByMatch: (matchId: string) => ScoreChangeEvent[];
  getEventsByTournament: (tournamentId: string) => ScoreChangeEvent[];
  getLastEvent: (matchId: string) => ScoreChangeEvent | undefined;
  deleteEventsByTournament: (tournamentId: string) => void;
  deleteEventsByMatch: (matchId: string) => void;
}

export const useScoreHistoryStore = create<ScoreHistoryState>()(
  persist(
    (set, get) => ({
      events: {},

      addEvent: (event) =>
        set((state) => ({
          events: { ...state.events, [event.id]: event },
        })),

      getEventsByMatch: (matchId) => {
        const { events } = get();
        return Object.values(events)
          .filter((e) => e.matchId === matchId)
          .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      },

      getEventsByTournament: (tournamentId) => {
        const { events } = get();
        return Object.values(events)
          .filter((e) => e.tournamentId === tournamentId)
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      },

      getLastEvent: (matchId) => {
        const { events } = get();
        const matchEvents = Object.values(events)
          .filter((e) => e.matchId === matchId)
          .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        return matchEvents[0];
      },

      deleteEventsByTournament: (tournamentId) =>
        set((state) => {
          const events = { ...state.events };
          Object.keys(events).forEach((id) => {
            if (events[id].tournamentId === tournamentId) delete events[id];
          });
          return { events };
        }),

      deleteEventsByMatch: (matchId) =>
        set((state) => {
          const events = { ...state.events };
          Object.keys(events).forEach((id) => {
            if (events[id].matchId === matchId) delete events[id];
          });
          return { events };
        }),
    }),
    { name: 'badminton-score-history' }
  )
);
