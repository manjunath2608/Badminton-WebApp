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

function getNormalizedTemplates(templates: Record<string, TournamentTemplate>) {
  const merged = { ...templates };
  OLD_BUILTIN_IDS.forEach((id) => {
    delete merged[id];
  });
  BUILT_IN_TEMPLATES.forEach((template) => {
    merged[template.id] = template;
  });
  return merged;
}

function sortTemplates(templates: TournamentTemplate[]) {
  return [...templates].sort((a, b) => {
    if (a.isBuiltIn && !b.isBuiltIn) return -1;
    if (!a.isBuiltIn && b.isBuiltIn) return 1;
    return a.name.localeCompare(b.name);
  });
}

export function getVisibleTemplates(templates: Record<string, TournamentTemplate>) {
  return sortTemplates(Object.values(getNormalizedTemplates(templates)));
}

export function getVisibleTemplate(templates: Record<string, TournamentTemplate>, id: string) {
  return getNormalizedTemplates(templates)[id];
}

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

      getTemplates: () => getVisibleTemplates(get().templates),

      getTemplate: (id) => getVisibleTemplate(get().templates, id),
    }),
    { name: 'badminton-templates' }
  )
);
