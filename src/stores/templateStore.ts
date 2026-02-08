import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { TournamentTemplate } from '../types';

const BUILT_IN_TEMPLATES: TournamentTemplate[] = [
  {
    id: 'builtin-casual-8',
    name: 'Casual 8-Team',
    description: 'Relaxed tournament — 15 points, 1 set, no deuce. Perfect for a fun evening!',
    isBuiltIn: true,
    icon: '🎉',
    settings: {
      pointsPerSet: 15,
      numberOfSets: 1,
      deuceRule: 'no_deuce',
      pairsAdvancingPerGroup: 2,
      thirdPlacePlayoff: false,
      numberOfGroups: 2,
    },
    numberOfCourts: 2,
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-competitive-16',
    name: 'Competitive 16-Team',
    description: 'Full competitive format — 21 points, best of 3, standard deuce rules.',
    isBuiltIn: true,
    icon: '🏆',
    settings: {
      pointsPerSet: 21,
      numberOfSets: 3,
      deuceRule: 'standard',
      pairsAdvancingPerGroup: 2,
      thirdPlacePlayoff: true,
      numberOfGroups: 4,
    },
    numberOfCourts: 4,
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-quick-6',
    name: 'Quick 6-Team',
    description: 'Fast-paced matches — 11 points, best of 3, no deuce. Done in under an hour!',
    isBuiltIn: true,
    icon: '⚡',
    settings: {
      pointsPerSet: 11,
      numberOfSets: 3,
      deuceRule: 'no_deuce',
      pairsAdvancingPerGroup: 2,
      thirdPlacePlayoff: true,
      numberOfGroups: 2,
    },
    numberOfCourts: 2,
    createdAt: '2024-01-01T00:00:00.000Z',
  },
  {
    id: 'builtin-standard-12',
    name: 'Standard 12-Team',
    description: 'Balanced format — 21 points, 1 set per match, 3 groups of 4.',
    isBuiltIn: true,
    icon: '🎯',
    settings: {
      pointsPerSet: 21,
      numberOfSets: 1,
      deuceRule: 'no_deuce',
      pairsAdvancingPerGroup: 2,
      thirdPlacePlayoff: true,
      numberOfGroups: 3,
    },
    numberOfCourts: 3,
    createdAt: '2024-01-01T00:00:00.000Z',
  },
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
        // Ensure built-in templates are always present
        if (!_initialized) {
          const merged = { ...templates };
          BUILT_IN_TEMPLATES.forEach((t) => {
            if (!merged[t.id]) merged[t.id] = t;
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
