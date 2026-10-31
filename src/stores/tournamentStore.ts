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

function categoryEndsAt(parent: Tournament, category: CategoryConfig): string | undefined {
  if (!category.endTime) return parent.endsAt;
  const datePart = (parent.startsAt || parent.date || new Date().toISOString()).split('T')[0];
  return `${datePart}T${category.endTime}:00`;
}

function positiveNumber(value: number | undefined, fallback: number): number {
  return value && value > 0 ? value : fallback;
}

function nonNegativeNumber(value: number | undefined, fallback: number): number {
  return value !== undefined && value >= 0 ? value : fallback;
}

function categoryCourtCount(parent: Tournament, category?: CategoryConfig): number {
  return positiveNumber(category?.numberOfCourts, parent.numberOfCourts);
}

function categoryFormat(parent: Tournament, category?: CategoryConfig): TournamentFormat | undefined {
  return category?.format || parent.format;
}

function categorySettings(parent: Tournament, category?: CategoryConfig): TournamentSettings {
  const parentSettings = parent.settings;
  const categoryRules = category?.settings;
  const numberOfSets = positiveNumber(categoryRules?.numberOfSets, parentSettings.numberOfSets);
  const deuceRule = categoryRules?.deuceRule || parentSettings.deuceRule;
  const allowMatchDraws = numberOfSets === 2
    ? categoryRules?.allowMatchDraws ?? parentSettings.allowMatchDraws ?? false
    : false;
  // killGamePoints only exists for the "2 games + kill game" format (2 sets, draws off). It is NEVER
  // kept for other formats: a leftover value would turn set 3 of a best of 3 into a kill game.
  const storedKillGamePoints = positiveNumber(categoryRules?.killGamePoints, parentSettings.killGamePoints || 0) || undefined;
  const killGamePoints = numberOfSets === 2 && !allowMatchDraws
    ? storedKillGamePoints || 3
    : undefined;
  const parentKnockout = parentSettings.knockoutSettings;
  const categoryKnockout = categoryRules?.knockoutSettings;
  const hasKnockoutSettings = !!parentKnockout || !!categoryKnockout;
  const pointsPerSet = positiveNumber(categoryRules?.pointsPerSet, parentSettings.pointsPerSet);
  const deuceCap = deuceRule === 'standard' ? categoryRules?.deuceCap || parentSettings.deuceCap : undefined;
  // Knockout values the category and parent both leave unset fall back to this category's
  // GROUP rules (never a hard-coded 1 set / standard deuce).
  const knockoutDeuceRule = categoryKnockout?.deuceRule || parentKnockout?.deuceRule;
  const knockoutDeuceCap = categoryKnockout?.deuceCap || parentKnockout?.deuceCap || (knockoutDeuceRule ? undefined : deuceCap);
  const knockoutSetsUnset = !positiveNumber(categoryKnockout?.numberOfSets, parentKnockout?.numberOfSets || 0);
  const knockoutNumberOfSets = positiveNumber(categoryKnockout?.numberOfSets, parentKnockout?.numberOfSets || numberOfSets);
  // Same rule for the knockout: a kill game only when the knockout itself resolves to 2 sets.
  const knockoutKillGamePoints = knockoutNumberOfSets === 2
    ? categoryKnockout?.killGamePoints || parentKnockout?.killGamePoints
      || (knockoutSetsUnset ? killGamePoints || storedKillGamePoints : undefined)
    : undefined;

  return {
    pointsPerSet,
    numberOfSets,
    deuceRule,
    ...(deuceCap ? { deuceCap } : {}),
    allowMatchDraws,
    pairsAdvancingPerGroup: positiveNumber(categoryRules?.pairsAdvancingPerGroup, parentSettings.pairsAdvancingPerGroup || 1),
    wildcardAdvancers: nonNegativeNumber(categoryRules?.wildcardAdvancers, parentSettings.wildcardAdvancers || 0),
    qualifiedTeamsCount: categoryRules?.qualifiedTeamsCount ?? parentSettings.qualifiedTeamsCount,
    placementPlayoffType: categoryRules?.placementPlayoffType || parentSettings.placementPlayoffType,
    thirdPlacePlayoff: categoryRules?.thirdPlacePlayoff ?? parentSettings.thirdPlacePlayoff ?? true,
    numberOfGroups: categoryRules?.numberOfGroups ?? parentSettings.numberOfGroups ?? 0,
    ...(killGamePoints ? { killGamePoints } : {}),
    knockoutFormat: categoryRules?.knockoutFormat || parentSettings.knockoutFormat || 'bracket',
    ...(hasKnockoutSettings ? {
      knockoutSettings: {
        pointsPerSet: positiveNumber(categoryKnockout?.pointsPerSet, parentKnockout?.pointsPerSet || pointsPerSet),
        numberOfSets: knockoutNumberOfSets,
        deuceRule: knockoutDeuceRule || deuceRule,
        ...(knockoutDeuceCap ? { deuceCap: knockoutDeuceCap } : {}),
        ...(knockoutKillGamePoints ? { killGamePoints: knockoutKillGamePoints } : {}),
        // Plate (consolation bracket) settings: category value wins, parent is the fallback.
        ...((categoryKnockout?.plateEnabled ?? parentKnockout?.plateEnabled) !== undefined
          ? { plateEnabled: categoryKnockout?.plateEnabled ?? parentKnockout?.plateEnabled }
          : {}),
        ...((categoryKnockout?.plateLabel || parentKnockout?.plateLabel)
          ? { plateLabel: categoryKnockout?.plateLabel || parentKnockout?.plateLabel }
          : {}),
        ...((categoryKnockout?.plateMaxRank ?? parentKnockout?.plateMaxRank) !== undefined
          ? { plateMaxRank: categoryKnockout?.plateMaxRank ?? parentKnockout?.plateMaxRank }
          : {}),
        ...((categoryKnockout?.plateThirdPlacePlayoff ?? parentKnockout?.plateThirdPlacePlayoff) !== undefined
          ? { plateThirdPlacePlayoff: categoryKnockout?.plateThirdPlacePlayoff ?? parentKnockout?.plateThirdPlacePlayoff }
          : {}),
        ...((categoryKnockout?.plateWinnerTakesThird ?? parentKnockout?.plateWinnerTakesThird) !== undefined
          ? { plateWinnerTakesThird: categoryKnockout?.plateWinnerTakesThird ?? parentKnockout?.plateWinnerTakesThird }
          : {}),
      },
    } : {}),
  };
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
          // The plate bracket cannot outlive the main bracket: clearing the knockout (reset /
          // regenerate) clears the plate too unless the caller sets plateBracket explicitly.
          const clearsMainOnly = 'knockoutBracket' in data && data.knockoutBracket === undefined && !('plateBracket' in data);
          return {
            tournaments: {
              ...state.tournaments,
              [id]: {
                ...existing,
                ...data,
                ...(clearsMainOnly ? { plateBracket: undefined } : {}),
                updatedAt: new Date().toISOString(),
              },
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
            endsAt: categoryEndsAt(parent, cat),
            venue: parent.venue,
            numberOfCourts: categoryCourtCount(parent, cat),
            tournamentType: parent.tournamentType,
            format: categoryFormat(parent, cat),
            status: 'registration',
            settings: categorySettings(parent, cat),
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
              // A category is never an event of its own: drop a stray eventMode a category setup save left behind.
              const { eventMode: _eventMode, ...childFields } = child;
              updated[childId] = {
                ...childFields,
                settings: categorySettings(parent, category),
                venue: parent.venue,
                date: parent.date,
                startsAt: category ? categoryStartsAt(parent, category) : parent.startsAt,
                endsAt: category ? categoryEndsAt(parent, category) : parent.endsAt,
                format: categoryFormat(parent, category),
                numberOfCourts: categoryCourtCount(parent, category),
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
