import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { v4 as uuidv4 } from 'uuid';
import { Tournament, TournamentStatus, TournamentSettings, TournamentType, CategoryConfig, EventMode, TournamentFormat } from '../types';
import { categoryDisplayName } from '../types/category';

function categoryStartsAt(parent: Tournament, category: CategoryConfig): string | undefined {
  if (!category.startTime) return parent.startsAt;
  const datePart = (parent.startsAt || parent.date || new Date().toISOString()).split('T')[0];
  return `${datePart}T${category.startTime}:00`;
}

interface TournamentState {
  tournaments: Record<string, Tournament>;
  activeTournamentId: string | null;
  createTournament: (data: {
    name: string;
    date: string;
    startsAt?: string;
    endsAt?: string;
    venue: string;
    venueLat?: number;
    venueLon?: number;
    numberOfCourts: number;
    settings: TournamentSettings;
    tournamentType?: TournamentType;
    eventMode?: EventMode;
    format?: TournamentFormat;
  }) => string;
  updateTournament: (id: string, data: Partial<Tournament>) => void;
  deleteTournament: (id: string) => void;
  setActiveTournament: (id: string | null) => void;
  setTournamentStatus: (id: string, status: TournamentStatus) => void;
  getTournament: (id: string) => Tournament | undefined;
  getActiveTournament: () => Tournament | undefined;
  duplicateTournament: (sourceId: string, newName: string) => string | null;

  // ── Tourny Style (categories) ──
  createChildTournaments: (parentId: string, categories: CategoryConfig[]) => string[];
  getChildTournaments: (parentId: string) => Tournament[];
  isChildTournament: (id: string) => boolean;
  syncChildSettings: (parentId: string) => void;
  deleteChildTournaments: (parentId: string) => void;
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
        // Children cannot be duplicated directly — duplicate the parent instead
        if (source.parentTournamentId) return null;
        const id = uuidv4();
        const now = new Date().toISOString();
        const copiedCategories = source.tournyStyleCategories?.map(c => ({ ...c }));
        const tournament: Tournament = {
          id,
          name: newName,
          date: new Date().toISOString().split('T')[0],
          venue: source.venue,
          numberOfCourts: source.numberOfCourts,
          tournamentType: source.tournamentType,
          settings: { ...source.settings },
          status: 'registration',
          createdAt: now,
          updatedAt: now,
          // Preserve Tourny Style config and rebuild fresh child lanes for the copy.
          ...(source.eventMode ? { eventMode: source.eventMode } : {}),
          ...(source.format ? { format: source.format } : {}),
          ...(source.tournyStyleEnabled ? { tournyStyleEnabled: true } : {}),
          ...(copiedCategories ? { tournyStyleCategories: copiedCategories } : {}),
        };
        set((state) => ({
          tournaments: { ...state.tournaments, [id]: tournament },
          activeTournamentId: id,
        }));
        if (source.tournyStyleEnabled && copiedCategories?.some(c => c.isActive)) {
          get().createChildTournaments(id, copiedCategories);
        }
        return id;
      },

      getTournament: (id) => get().tournaments[id],
      getActiveTournament: () => {
        const { activeTournamentId, tournaments } = get();
        return activeTournamentId ? tournaments[activeTournamentId] : undefined;
      },

      // ── Tourny Style (categories) ──

      createChildTournaments: (parentId, categories) => {
        const parent = get().tournaments[parentId];
        if (!parent) return [];
        const now = new Date().toISOString();
        const activeCategories = categories.filter(c => c.isActive);
        const childIds: string[] = [];
        const newTournaments: Record<string, Tournament> = {};

        for (const cat of activeCategories) {
          const childId = uuidv4();
          childIds.push(childId);
          const label = categoryDisplayName(cat);
          newTournaments[childId] = {
            id: childId,
            name: `${parent.name} — ${label}`,
            date: parent.date,
            startsAt: categoryStartsAt(parent, cat),
            endsAt: parent.endsAt,
            venue: parent.venue,
            numberOfCourts: parent.numberOfCourts,
            tournamentType: parent.tournamentType,
            format: parent.format,
            status: 'registration',
            settings: { ...parent.settings },
            createdAt: now,
            updatedAt: now,
            parentTournamentId: parentId,
            categoryId: cat.id,
            categoryLabel: label,
          };
        }

        set((state) => ({
          tournaments: {
            ...state.tournaments,
            ...newTournaments,
            [parentId]: {
              ...state.tournaments[parentId],
              childTournamentIds: childIds,
              tournyStyleEnabled: true,
              tournyStyleCategories: categories,
              updatedAt: now,
            },
          },
        }));
        return childIds;
      },

      getChildTournaments: (parentId) =>
        Object.values(get().tournaments)
          .filter(t => t.parentTournamentId === parentId)
          .sort((a, b) => (a.categoryLabel || '').localeCompare(b.categoryLabel || '')),

      isChildTournament: (id) => !!get().tournaments[id]?.parentTournamentId,

      syncChildSettings: (parentId) => {
        const parent = get().tournaments[parentId];
        if (!parent || !parent.childTournamentIds) return;
        const now = new Date().toISOString();
        set((state) => {
          const updated = { ...state.tournaments };
          for (const childId of parent.childTournamentIds!) {
            const child = updated[childId];
            const category = parent.tournyStyleCategories?.find(c => c.id === child?.categoryId);
            if (child) {
              updated[childId] = {
                ...child,
                settings: { ...parent.settings },
                venue: parent.venue,
                date: parent.date,
                startsAt: category ? categoryStartsAt(parent, category) : parent.startsAt,
                endsAt: parent.endsAt,
                format: parent.format,
                numberOfCourts: parent.numberOfCourts,
                updatedAt: now,
              };
            }
          }
          return { tournaments: updated };
        });
      },

      deleteChildTournaments: (parentId) => {
        const parent = get().tournaments[parentId];
        if (!parent || !parent.childTournamentIds) return;
        const childIds = parent.childTournamentIds;
        set((state) => {
          const updated = { ...state.tournaments };
          for (const childId of childIds) {
            delete updated[childId];
          }
          // Clear parent's child references
          updated[parentId] = {
            ...updated[parentId],
            childTournamentIds: undefined,
            tournyStyleEnabled: false,
            tournyStyleCategories: undefined,
            updatedAt: new Date().toISOString(),
          };
          return { tournaments: updated };
        });
      },
    }),
    { name: 'badminton-tournaments' }
  )
);
