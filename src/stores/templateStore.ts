import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { TournamentTemplate } from '../types';

const BUILT_IN_TEMPLATES: TournamentTemplate[] = [
  {
    id: 'builtin-shuttle-smashers',
    name: 'Shuttle Smashers 🏸',
    description: 'Best of 2 games to 15 points. If tied 1-1, a kill game to 3 points decides it all! 🔥',
    isBuiltIn: true,
    icon: '🏸',
    settings: {
      pointsPerSet: 15,
      numberOfSets: 2,
      deuceRule: 'no_deuce',
      pairsAdvancingPerGroup: 1,
      thirdPlacePlayoff: true,
      numberOfGroups: 4,
      killGamePoints: 3,
      knockoutFormat: 'bracket',
    },
    numberOfCourts: 4,
    createdAt: '2024-01-01T00:00:00.000Z',
  },
];

// Old built-in IDs to clean up from localStorage
const OLD_BUILTIN_IDS = [
  'builtin-casual-8',
  'builtin-competitive-16',
  'builtin-quick-6',
  'builtin-standard-12',
];

interface TemplateState {
  templates: Record<string, TournamentTemplate>;
  _initialized: boolean;
  addTemplate: (template: TournamentTemplate) => void;
  deleteTemplate: (id: string) => void;
  getTemplates: () => TournamentTemplate[];
  getTemplate: (id: string) => TournamentTemplate | undefined;
}

export const useTemplateStore = create<TemplateState>()(
  persist(
    (set, get) => ({
      templates: {},
      _initialized: false,

      addTemplate: (template) =>
        set((state) => ({
          templates: { ...state.templates, [template.id]: template },
        })),

      deleteTemplate: (id) =>
        set((state) => {
          const t = state.templates[id];
          if (t?.isBuiltIn) return state; // Cannot delete built-in templates
          const templates = { ...state.templates };
          delete templates[id];
          return { templates };
        }),

      getTemplates: () => {
        const { templates, _initialized } = get();
        // Ensure built-in templates are always present and old ones are cleaned up
        if (!_initialized) {
          const merged = { ...templates };
          // Remove old built-in templates
          OLD_BUILTIN_IDS.forEach((id) => {
            delete merged[id];
          });
          // Add new built-in templates
          BUILT_IN_TEMPLATES.forEach((t) => {
            merged[t.id] = t; // Always overwrite to ensure latest config
          });
          set({ templates: merged, _initialized: true });
          return Object.values(merged).sort((a, b) => {
            if (a.isBuiltIn && !b.isBuiltIn) return -1;
            if (!a.isBuiltIn && b.isBuiltIn) return 1;
            return a.name.localeCompare(b.name);
          });
        }
        return Object.values(templates).sort((a, b) => {
          if (a.isBuiltIn && !b.isBuiltIn) return -1;
          if (!a.isBuiltIn && b.isBuiltIn) return 1;
          return a.name.localeCompare(b.name);
        });
      },

      getTemplate: (id) => get().templates[id],
    }),
    { name: 'badminton-templates' }
  )
);
