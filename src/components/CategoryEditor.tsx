import { useMemo, useState, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  Circle,
  Layers,
  Plus,
  Sparkles,
  Settings,
  Tag,
  Trash2,
  Trophy,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { CategoryConfig, DeuceRule, FORMAT_META, KnockoutFormat, SELECTABLE_TOURNAMENT_FORMATS, SkillTier, TournamentFormat, TournamentSettings } from '../types';
import { CATEGORY_QUICK_ADD, formatSkillTier, makeCategoryId } from '../types/category';
import { formatUsesGroupQualifiers, formatUsesGroups, formatUsesKnockoutSettings } from '../utils/tournamentFormats';
import { PlateSettingsFields } from './PlateSettingsFields';
import { canOfferPlate, plateFieldsFromForm, plateFormFromKnockout, type PlateFormState } from '../utils/plateSettings';

interface Props {
  categories: CategoryConfig[];
  onChange: (next: CategoryConfig[]) => void;
  defaultFormat?: TournamentFormat;
  defaultSettings?: TournamentSettings;
  defaultCourtCount?: number;
  defaultCourtNames?: string[];
  mode?: 'create' | 'settings';
  /** Registered team count per category id, used for the Plate preview. */
  teamCounts?: Record<string, number>;
}

type TierOption = {
  value: SkillTier | '';
  label: string;
  shortLabel: string;
  Icon: LucideIcon;
  chipClass: string;
  buttonClass: string;
  selectedClass: string;
  accentClass: string;
  indicatorClass: string;
};

const TIERS: TierOption[] = [
  {
    value: '',
    label: 'No tier',
    shortLabel: 'None',
    Icon: Circle,
    chipClass: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-700/70 dark:text-slate-300 dark:border-slate-600/60',
    buttonClass: 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600',
    selectedClass: 'border-slate-400 bg-slate-100 text-slate-900 ring-2 ring-slate-200 dark:border-slate-400 dark:bg-slate-700 dark:text-slate-100 dark:ring-slate-600/50',
    accentClass: 'bg-slate-400',
    indicatorClass: 'bg-slate-400',
  },
  {
    value: 'starter',
    label: 'Starter',
    shortLabel: 'Starter',
    Icon: Tag,
    chipClass: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/35 dark:text-emerald-300 dark:border-emerald-700/50',
    buttonClass: 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100/80 dark:border-emerald-800/60 dark:bg-emerald-900/15 dark:text-emerald-300',
    selectedClass: 'border-emerald-500 bg-emerald-100 text-emerald-900 ring-2 ring-emerald-200 dark:border-emerald-400 dark:bg-emerald-900/40 dark:text-emerald-100 dark:ring-emerald-800/60',
    accentClass: 'bg-emerald-500',
    indicatorClass: 'bg-emerald-500',
  },
  {
    value: 'beginner_plus',
    label: 'Beginner+',
    shortLabel: 'Beginner+',
    Icon: Sparkles,
    chipClass: 'bg-sky-100 text-sky-700 border-sky-200 dark:bg-sky-900/35 dark:text-sky-300 dark:border-sky-700/50',
    buttonClass: 'border-sky-200 bg-sky-50/70 text-sky-700 hover:border-sky-300 hover:bg-sky-100/80 dark:border-sky-800/60 dark:bg-sky-900/15 dark:text-sky-300',
    selectedClass: 'border-sky-500 bg-sky-100 text-sky-900 ring-2 ring-sky-200 dark:border-sky-400 dark:bg-sky-900/40 dark:text-sky-100 dark:ring-sky-800/60',
    accentClass: 'bg-sky-500',
    indicatorClass: 'bg-sky-500',
  },
  {
    value: 'intermediate',
    label: 'Intermediate',
    shortLabel: 'Mid',
    Icon: Layers,
    chipClass: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/35 dark:text-amber-300 dark:border-amber-700/50',
    buttonClass: 'border-amber-200 bg-amber-50/70 text-amber-700 hover:border-amber-300 hover:bg-amber-100/80 dark:border-amber-800/60 dark:bg-amber-900/15 dark:text-amber-300',
    selectedClass: 'border-amber-500 bg-amber-100 text-amber-900 ring-2 ring-amber-200 dark:border-amber-400 dark:bg-amber-900/40 dark:text-amber-100 dark:ring-amber-800/60',
    accentClass: 'bg-amber-500',
    indicatorClass: 'bg-amber-500',
  },
  {
    value: 'open',
    label: 'Open',
    shortLabel: 'Open',
    Icon: Trophy,
    chipClass: 'bg-fuchsia-100 text-fuchsia-700 border-fuchsia-200 dark:bg-fuchsia-900/35 dark:text-fuchsia-300 dark:border-fuchsia-700/50',
    buttonClass: 'border-fuchsia-200 bg-fuchsia-50/70 text-fuchsia-700 hover:border-fuchsia-300 hover:bg-fuchsia-100/80 dark:border-fuchsia-800/60 dark:bg-fuchsia-900/15 dark:text-fuchsia-300',
    selectedClass: 'border-fuchsia-500 bg-fuchsia-100 text-fuchsia-900 ring-2 ring-fuchsia-200 dark:border-fuchsia-400 dark:bg-fuchsia-900/40 dark:text-fuchsia-100 dark:ring-fuchsia-800/60',
    accentClass: 'bg-fuchsia-500',
    indicatorClass: 'bg-fuchsia-500',
  },
];

const CATEGORY_BUNDLES: { label: string; categories: { name: string; skillTier?: SkillTier }[] }[] = [
  {
    label: 'Classic doubles',
    categories: [
      { name: "Men's Doubles" },
      { name: "Women's Doubles" },
      { name: 'Mixed Doubles' },
    ],
  },
  {
    label: 'Skill ladder',
    categories: [
      { name: 'Starter Doubles', skillTier: 'starter' },
      { name: 'Beginner+ Doubles', skillTier: 'beginner_plus' },
      { name: 'Intermediate Doubles', skillTier: 'intermediate' },
      { name: 'Open Doubles', skillTier: 'open' },
    ],
  },
];

const normalizeName = (name: string) => name.trim().toLowerCase();

const editableCategoryName = (category: CategoryConfig) => (category.name ?? category.label ?? '').trim();

const getTier = (tier?: SkillTier) => TIERS.find(option => option.value === (tier || '')) || TIERS[0];

const FALLBACK_SETTINGS: TournamentSettings = {
  pointsPerSet: 21,
  numberOfSets: 3,
  deuceRule: 'standard',
  pairsAdvancingPerGroup: 1,
  thirdPlacePlayoff: true,
  numberOfGroups: 0,
  knockoutFormat: 'bracket',
};

const controlClass = 'min-h-11 sm:min-h-10 w-full rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-sm font-semibold text-slate-900 outline-none transition-all hover:border-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-slate-700 dark:bg-slate-950/60 dark:text-slate-100 dark:hover:border-slate-500 dark:focus:ring-primary-900/40';
const miniLabel = 'block text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400';

function cloneSettings(settings: TournamentSettings): TournamentSettings {
  return {
    ...settings,
    ...(settings.knockoutSettings ? { knockoutSettings: { ...settings.knockoutSettings } } : {}),
  };
}

function pickPlate<T>(own: T | undefined, fallback: T | undefined): T | undefined {
  return own !== undefined ? own : fallback;
}

function resolveCategorySettings(category: CategoryConfig, fallback: TournamentSettings): TournamentSettings {
  const rules = category.settings || {};
  const knockout = rules.knockoutSettings || fallback.knockoutSettings;
  const { knockoutSettings: _ownKnockout, ...ownRules } = rules;
  const merged: TournamentSettings = {
    ...fallback,
    ...ownRules,
  };
  // killGamePoints belongs to the "2 games + kill game" format only; drop a stale value for any other
  // format so it can never turn set 3 of a best of 3 into a kill game (see normalizeScoringSettings).
  if (!(merged.numberOfSets === 2 && !merged.allowMatchDraws)) delete merged.killGamePoints;
  const knockoutSets = knockout ? (knockout.numberOfSets || fallback.knockoutSettings?.numberOfSets || 1) : 0;
  return {
    ...merged,
    knockoutSettings: knockout ? {
      pointsPerSet: knockout.pointsPerSet || fallback.knockoutSettings?.pointsPerSet || fallback.pointsPerSet,
      numberOfSets: knockoutSets,
      deuceRule: knockout.deuceRule || fallback.knockoutSettings?.deuceRule || 'standard',
      ...(knockout.deuceCap || fallback.knockoutSettings?.deuceCap ? { deuceCap: knockout.deuceCap || fallback.knockoutSettings?.deuceCap } : {}),
      ...(knockoutSets === 2 && (knockout.killGamePoints || fallback.knockoutSettings?.killGamePoints) ? { killGamePoints: knockout.killGamePoints || fallback.knockoutSettings?.killGamePoints } : {}),
      // Plate fields: the category's own value wins, the event default is the fallback (mirrors tournamentStore.categorySettings).
      ...(pickPlate(knockout.plateEnabled, fallback.knockoutSettings?.plateEnabled) !== undefined
        ? { plateEnabled: pickPlate(knockout.plateEnabled, fallback.knockoutSettings?.plateEnabled) } : {}),
      ...((knockout.plateLabel || fallback.knockoutSettings?.plateLabel)
        ? { plateLabel: knockout.plateLabel || fallback.knockoutSettings?.plateLabel } : {}),
      ...(pickPlate(knockout.plateMaxRank, fallback.knockoutSettings?.plateMaxRank) !== undefined
        ? { plateMaxRank: pickPlate(knockout.plateMaxRank, fallback.knockoutSettings?.plateMaxRank) } : {}),
      ...(pickPlate(knockout.plateThirdPlacePlayoff, fallback.knockoutSettings?.plateThirdPlacePlayoff) !== undefined
        ? { plateThirdPlacePlayoff: pickPlate(knockout.plateThirdPlacePlayoff, fallback.knockoutSettings?.plateThirdPlacePlayoff) } : {}),
      ...(pickPlate(knockout.plateWinnerTakesThird, fallback.knockoutSettings?.plateWinnerTakesThird) !== undefined
        ? { plateWinnerTakesThird: pickPlate(knockout.plateWinnerTakesThird, fallback.knockoutSettings?.plateWinnerTakesThird) } : {}),
    } : undefined,
  };
}

function parseCourtNames(value: string): string[] {
  return value.split(/[\n,]/).map((name) => name.trim()).filter(Boolean);
}

function joinCourtNames(names: string[]): string {
  return names.join(', ');
}

function normalizeCourtNamesForCount(names: string[], count: number, fallbackNames: string[] = []): string[] {
  const safeCount = Math.max(1, count);
  return Array.from({ length: safeCount }, (_, index) => {
    const configuredName = names[index]?.trim();
    if (configuredName) return configuredName;
    const fallbackName = fallbackNames[index]?.trim();
    return fallbackName || `Court ${index + 1}`;
  });
}

function deuceCapOptions(target: number) {
  return [15, 21, 25, 30].filter((cap) => cap >= target);
}

function playoffFieldSizeOptions(groupCount: number, advancersPerGroup: number) {
  const baseQualifiers = Math.max(1, groupCount) * Math.max(1, advancersPerGroup);
  const options = new Set<number>([baseQualifiers, 2, 4, 8, 16]);
  return [...options]
    .filter((count) => count >= baseQualifiers && count <= 32)
    .sort((a, b) => a - b);
}

export function CategoryEditor({
  categories,
  onChange,
  defaultFormat = 'pool_to_bracket',
  defaultSettings = FALLBACK_SETTINGS,
  defaultCourtCount = 2,
  defaultCourtNames = [],
  mode = 'settings',
  teamCounts,
}: Props) {
  const [newName, setNewName] = useState('');
  const [newTier, setNewTier] = useState<SkillTier | ''>('');
  const [addMessage, setAddMessage] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [courtNameDrafts, setCourtNameDrafts] = useState<Record<string, string>>({});
  const fallbackSettings = defaultSettings || FALLBACK_SETTINGS;

  const names = useMemo(() => categories.map(category => normalizeName(editableCategoryName(category))), [categories]);
  const nameCounts = useMemo(
    () => names.reduce<Record<string, number>>((acc, name) => {
      if (name) acc[name] = (acc[name] || 0) + 1;
      return acc;
    }, {}),
    [names]
  );
  const activeCount = categories.filter(category => category.isActive).length;
  const inactiveCount = categories.length - activeCount;
  const hasDuplicateNames = Object.values(nameCounts).some(count => count > 1);
  const hasEmptyNames = categories.some(category => !editableCategoryName(category));
  const newNameNormalized = normalizeName(newName);
  const newNameExists = !!newNameNormalized && names.includes(newNameNormalized);
  const showDetailedSettings = mode !== 'create';

  const appendCategories = (items: { name: string; skillTier?: SkillTier }[]) => {
    const existing = new Set(names);
    const nextItems = items
      .map(item => ({ ...item, name: item.name.trim() }))
      .filter(item => item.name && !existing.has(normalizeName(item.name)))
      .map(item => {
        existing.add(normalizeName(item.name));
        return {
          id: makeCategoryId(),
          name: item.name,
          isActive: true,
          format: defaultFormat,
          numberOfCourts: defaultCourtCount,
          courtNames: normalizeCourtNamesForCount(defaultCourtNames, defaultCourtCount),
          settings: cloneSettings(fallbackSettings),
          ...(item.skillTier ? { skillTier: item.skillTier } : {}),
        };
      });

    if (nextItems.length === 0) {
      setAddMessage('Those categories are already in the list.');
      return;
    }

    onChange([...categories, ...nextItems]);
    setAddMessage('');
  };

  const handleAdd = (name?: string, tier?: SkillTier | '') => {
    const finalName = (name ?? newName).trim();
    const resolvedTier = tier ?? newTier;

    if (!finalName) {
      setAddMessage('Add a category name first.');
      return;
    }

    if (names.includes(normalizeName(finalName))) {
      setAddMessage(`${finalName} is already added.`);
      return;
    }

    const cat: CategoryConfig = {
      id: makeCategoryId(),
      name: finalName,
      isActive: true,
      format: defaultFormat,
      numberOfCourts: defaultCourtCount,
      courtNames: normalizeCourtNamesForCount(defaultCourtNames, defaultCourtCount),
      settings: cloneSettings(fallbackSettings),
      ...(resolvedTier ? { skillTier: resolvedTier as SkillTier } : {}),
    };

    onChange([...categories, cat]);
    setNewName('');
    setNewTier('');
    setAddMessage('');
  };

  const handleRemove = (id: string) => {
    if (selectedCategoryId === id) setSelectedCategoryId(null);
    setCourtNameDrafts(prev => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    onChange(categories.filter(category => category.id !== id));
  };
  const handleRename = (id: string, name: string) => onChange(categories.map(category => category.id === id ? { ...category, name } : category));
  const handleTier = (id: string, tier: SkillTier | '') => onChange(categories.map(category => category.id === id ? { ...category, skillTier: tier ? (tier as SkillTier) : undefined } : category));
  const handleStartTime = (id: string, startTime: string) => onChange(categories.map(category => category.id === id ? { ...category, startTime: startTime || undefined } : category));
  const handleEndTime = (id: string, endTime: string) => onChange(categories.map(category => category.id === id ? { ...category, endTime: endTime || undefined } : category));
  const handleCategoryPatch = (id: string, patch: Partial<CategoryConfig>) => onChange(categories.map(category => category.id === id ? { ...category, ...patch } : category));
  const handleSettingsPatch = (id: string, patch: Partial<TournamentSettings>) => onChange(categories.map(category => {
    if (category.id !== id) return category;
    return { ...category, settings: { ...resolveCategorySettings(category, fallbackSettings), ...patch } };
  }));
  const handleKnockoutSettingsPatch = (id: string, patch: Partial<NonNullable<TournamentSettings['knockoutSettings']>>) => onChange(categories.map(category => {
    if (category.id !== id) return category;
    const settings = resolveCategorySettings(category, fallbackSettings);
    const currentKnockout = settings.knockoutSettings || {
      pointsPerSet: settings.pointsPerSet,
      numberOfSets: 1,
      deuceRule: 'standard' as DeuceRule,
    };
    return {
      ...category,
      settings: {
        ...settings,
        knockoutSettings: { ...currentKnockout, ...patch },
      },
    };
  }));
  /** Plate form -> knockoutSettings, writing explicit false/true so a category can override the event default. */
  const handlePlateChange = (id: string, form: PlateFormState) => onChange(categories.map(category => {
    if (category.id !== id) return category;
    const settings = resolveCategorySettings(category, fallbackSettings);
    const advancing = Math.max(1, settings.pairsAdvancingPerGroup || 1);
    const base = settings.knockoutSettings || {
      pointsPerSet: settings.pointsPerSet,
      numberOfSets: settings.numberOfSets,
      deuceRule: settings.deuceRule,
    };
    const {
      plateEnabled: _enabled, plateLabel: _label, plateMaxRank: _maxRank, plateThirdPlacePlayoff: _third, plateWinnerTakesThird: _takesThird,
      ...scoring
    } = base;
    void _enabled; void _label; void _maxRank; void _third; void _takesThird;
    const fields = plateFieldsFromForm(form, advancing);
    return {
      ...category,
      settings: {
        ...settings,
        knockoutSettings: {
          ...scoring,
          ...(form.enabled ? fields : { plateEnabled: false }),
        },
      },
    };
  }));
  const resolveCategoryCourtNames = (category: CategoryConfig, count: number) => (
    normalizeCourtNamesForCount(category.courtNames || [], count, defaultCourtNames)
  );
  const handleCourtCountChange = (category: CategoryConfig, count: number) => {
    const nextCount = Math.max(1, count);
    const draft = courtNameDrafts[category.id];
    const sourceNames = draft !== undefined ? parseCourtNames(draft) : (category.courtNames || []);
    const nextCourtNames = normalizeCourtNamesForCount(sourceNames, nextCount, defaultCourtNames);
    setCourtNameDrafts(prev => {
      const next = { ...prev };
      delete next[category.id];
      return next;
    });
    handleCategoryPatch(category.id, {
      numberOfCourts: nextCount,
      courtNames: nextCourtNames,
    });
  };
  const handleCourtNamesBlur = (category: CategoryConfig, value: string) => {
    const count = category.numberOfCourts || defaultCourtCount;
    const nextCourtNames = normalizeCourtNamesForCount(parseCourtNames(value), count, defaultCourtNames);
    setCourtNameDrafts(prev => {
      const next = { ...prev };
      delete next[category.id];
      return next;
    });
    handleCategoryPatch(category.id, { courtNames: nextCourtNames });
  };
  const handleToggle = (id: string) => onChange(categories.map(category => category.id === id ? { ...category, isActive: !category.isActive } : category));
  const handleMove = (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= categories.length) return;
    const next = [...categories];
    const [item] = next.splice(index, 1);
    next.splice(nextIndex, 0, item);
    onChange(next);
  };
  const handleCategoryCardKeyDown = (event: KeyboardEvent<HTMLElement>, id: string) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setSelectedCategoryId(id);
    }
  };
  const selectedCategory = selectedCategoryId
    ? categories.find(category => category.id === selectedCategoryId) || null
    : null;
  const selectedCategoryIndex = selectedCategory
    ? categories.findIndex(category => category.id === selectedCategory.id)
    : -1;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(280px,0.72fr)]">
        <section className="rounded-2xl border border-slate-200/80 bg-white/88 p-4 shadow-sm shadow-slate-900/5 dark:border-slate-700/70 dark:bg-slate-900/45">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Build Categories</p>
              <h4 className="mt-1 text-base font-semibold text-slate-950 dark:text-slate-100">Add the event lanes</h4>
            </div>
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary-100 text-primary-700 dark:bg-primary-900/35 dark:text-primary-300">
              <Layers size={18} />
            </span>
          </div>

          <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px_auto]">
            <input
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setAddMessage('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAdd();
                }
              }}
              placeholder="Mixed Doubles, Men's A, Junior Open"
              className={`min-h-11 rounded-xl border px-3.5 py-2.5 text-sm font-medium text-slate-900 outline-none transition-all placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:bg-slate-950/70 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-500 dark:focus:ring-primary-900/40 ${
                newNameExists
                  ? 'border-amber-300 bg-amber-50/80 dark:border-amber-700 dark:bg-amber-900/15'
                  : 'border-slate-200 bg-white dark:border-slate-700'
              }`}
              aria-label="New category name"
            />
            <select
              value={newTier}
              onChange={(e) => setNewTier(e.target.value as SkillTier | '')}
              className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 outline-none transition-all hover:border-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-slate-700 dark:bg-slate-950/70 dark:text-slate-200 dark:hover:border-slate-500 dark:focus:ring-primary-900/40"
              aria-label="New category tier"
            >
              {TIERS.map(tier => <option key={tier.value || 'none'} value={tier.value}>{tier.label}</option>)}
            </select>
            <button
              type="button"
              onClick={() => handleAdd()}
              disabled={!newName.trim() || newNameExists}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-primary-900/10 transition-all hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none dark:focus:ring-offset-slate-900 dark:disabled:bg-slate-700"
            >
              <Plus size={16} />
              Add
            </button>
          </div>

          {addMessage && (
            <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-300">
              <AlertTriangle size={13} />
              {addMessage}
            </p>
          )}

          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {CATEGORY_BUNDLES.map(bundle => (
              <button
                key={bundle.label}
                type="button"
                onClick={() => appendCategories(bundle.categories)}
                className="group flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/75 px-3.5 py-3 text-left transition-all hover:border-primary-300 hover:bg-primary-50/60 dark:border-slate-700 dark:bg-slate-800/55 dark:hover:border-primary-700 dark:hover:bg-primary-900/20"
              >
                <span>
                  <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{bundle.label}</span>
                  <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{bundle.categories.length} categories</span>
                </span>
                <ChevronRight size={16} className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-primary-500" />
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200/80 bg-slate-50/85 p-4 dark:border-slate-700/70 dark:bg-slate-900/30">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Status</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-white bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-800/80">
              <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-300">
                <Check size={14} />
                <span className="text-xs font-semibold">Active</span>
              </div>
              <p className="mt-1 text-2xl font-black text-slate-950 dark:text-slate-100">{activeCount}</p>
            </div>
            <div className="rounded-xl border border-white bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-800/80">
              <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-300">
                <Circle size={14} />
                <span className="text-xs font-semibold">Paused</span>
              </div>
              <p className="mt-1 text-2xl font-black text-slate-950 dark:text-slate-100">{inactiveCount}</p>
            </div>
            <div className="rounded-xl border border-white bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-800/80">
              <div className="flex items-center gap-1.5 text-sky-600 dark:text-sky-300">
                <UsersRound size={14} />
                <span className="text-xs font-semibold">Total</span>
              </div>
              <p className="mt-1 text-2xl font-black text-slate-950 dark:text-slate-100">{categories.length}</p>
            </div>
          </div>

          <div className={`mt-3 rounded-xl border px-3 py-2.5 text-xs font-medium ${
            categories.length === 0
              ? 'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-400'
              : activeCount === 0 || hasDuplicateNames || hasEmptyNames
                ? 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800/60 dark:bg-amber-900/20 dark:text-amber-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-900/20 dark:text-emerald-200'
          }`}>
            {categories.length === 0
              ? 'Add at least one category to unlock the Tourny Style flow.'
              : activeCount === 0
                ? 'Turn on one category before saving.'
                : hasDuplicateNames
                  ? 'Rename duplicate categories before match day.'
                  : hasEmptyNames
                    ? 'Name every category before saving.'
                    : `${activeCount} active ${activeCount === 1 ? 'category is' : 'categories are'} ready.`}
          </div>
        </section>
      </div>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Configured Categories</p>
            <h4 className="mt-1 text-base font-semibold text-slate-950 dark:text-slate-100">
              {categories.length === 0 ? 'No categories yet' : `${categories.length} category ${categories.length === 1 ? 'lane' : 'lanes'}`}
            </h4>
          </div>
          {categories.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
              <Check size={13} className="text-emerald-500" />
              {activeCount} live
            </span>
          )}
        </div>

        {categories.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 p-6 text-center dark:border-slate-700 dark:bg-slate-900/30">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-primary-600 shadow-sm dark:bg-slate-800 dark:text-primary-300">
              <Layers size={22} />
            </div>
            <h4 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">Start with a template or create your first lane</h4>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Each active lane becomes a separate registration, group stage, and knockout tournament.
            </p>
          </div>
        ) : (
          <>
            <div className="grid gap-3 lg:grid-cols-2">
              {categories.map((cat, index) => {
              const rawName = editableCategoryName(cat);
              const name = rawName || `Category ${index + 1}`;
              const normalized = normalizeName(rawName);
              const duplicate = !!normalized && nameCounts[normalized] > 1;
              const tier = getTier(cat.skillTier);
              const categorySettings = resolveCategorySettings(cat, fallbackSettings);
              const categoryCourtCount = cat.numberOfCourts || defaultCourtCount;
              const isSelected = selectedCategoryId === cat.id;
              const resultLabel = categorySettings.numberOfSets === 2
                ? (categorySettings.allowMatchDraws ? 'no third set' : `${categorySettings.killGamePoints || 3}-point tiebreaker`)
                : categorySettings.numberOfSets === 1 ? 'single set' : `best of ${categorySettings.numberOfSets}`;

              return (
                <article
                  key={cat.id}
                  tabIndex={showDetailedSettings ? 0 : undefined}
                  onClick={showDetailedSettings ? () => setSelectedCategoryId(cat.id) : undefined}
                  onKeyDown={showDetailedSettings ? (event) => handleCategoryCardKeyDown(event, cat.id) : undefined}
                  aria-label={`${name} category lane`}
                  aria-current={showDetailedSettings && isSelected ? 'true' : undefined}
                  className={`relative overflow-hidden rounded-2xl border bg-white p-4 shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 dark:bg-slate-900/75 dark:focus:ring-offset-slate-900 ${
                    showDetailedSettings ? 'cursor-pointer' : ''
                  } ${
                    showDetailedSettings && isSelected
                      ? 'border-primary-300 shadow-primary-900/10 ring-2 ring-primary-100 dark:border-primary-600 dark:ring-primary-900/35'
                      : cat.isActive
                      ? 'border-slate-200 shadow-slate-900/5 dark:border-slate-700'
                      : 'border-slate-200/70 opacity-70 dark:border-slate-800'
                  }`}
                >
                  <span className={`absolute inset-y-0 left-0 w-1 ${tier.accentClass}`} />
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-2 pl-1">
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation();
                        handleToggle(cat.id);
                      }}
                      title={cat.isActive ? 'Pause category' : 'Activate category'}
                      aria-label={cat.isActive ? `Pause ${name}` : `Activate ${name}`}
                      className={`mt-0.5 flex h-11 w-11 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl border transition-all focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900 ${
                        cat.isActive
                          ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm shadow-emerald-900/20'
                          : 'border-slate-300 bg-white text-slate-400 hover:border-emerald-300 hover:text-emerald-600 dark:border-slate-700 dark:bg-slate-800'
                      }`}
                    >
                      {cat.isActive ? <Check size={17} /> : <Circle size={17} />}
                    </button>

                    <div className="min-w-0 flex-1 basis-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-lg bg-slate-100 px-2 text-xs font-black text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                          {index + 1}
                        </span>
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold ${tier.chipClass}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${tier.indicatorClass}`} />
                          {formatSkillTier(cat.skillTier) || 'No tier'}
                        </span>
                        <span className={`rounded-full px-2 py-1 text-[11px] font-bold ${
                          cat.isActive
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/25 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                        }`}>
                          {cat.isActive ? 'Active' : 'Paused'}
                        </span>
                        {showDetailedSettings && (
                          <>
                            <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                              {categorySettings.pointsPerSet} pts · {resultLabel}
                            </span>
                            <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                              {categoryCourtCount} court{categoryCourtCount === 1 ? '' : 's'}
                            </span>
                          </>
                        )}
                      </div>

                      <input
                        value={cat.name ?? cat.label ?? ''}
                        onChange={(e) => handleRename(cat.id, e.target.value)}
                        placeholder="Category name"
                        className={`mt-3 w-full rounded-xl border px-3 py-2.5 text-base font-semibold text-slate-950 outline-none transition-all placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:text-slate-100 dark:placeholder:text-slate-500 dark:hover:border-slate-500 dark:focus:ring-primary-900/40 ${
                          duplicate || !rawName
                            ? 'border-amber-300 bg-amber-50/80 dark:border-amber-700 dark:bg-amber-900/15'
                            : 'border-slate-200 bg-slate-50/80 dark:border-slate-700 dark:bg-slate-950/60'
                        }`}
                        aria-label={`Category ${index + 1} name`}
                      />
                      {(duplicate || !rawName) && (
                        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-300">
                          <AlertTriangle size={13} />
                          {duplicate ? 'This name is already used.' : 'Category name is required.'}
                        </p>
                      )}
                    </div>

                    <div className="flex w-full shrink-0 items-center justify-end gap-2 border-t border-slate-100 pt-2 sm:w-auto sm:gap-1 sm:border-0 sm:pt-0 dark:border-slate-800" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleMove(index, -1)}
                        disabled={index === 0}
                        title="Move up"
                        aria-label={`Move ${name} up`}
                        className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-30 sm:h-9 sm:w-9 sm:border-transparent dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ArrowUp size={18} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(index, 1)}
                        disabled={index === categories.length - 1}
                        title="Move down"
                        aria-label={`Move ${name} down`}
                        className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-30 sm:h-9 sm:w-9 sm:border-transparent dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <ArrowDown size={18} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(cat.id)}
                        title="Remove category"
                        aria-label={`Remove ${name}`}
                        className="flex h-11 w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 sm:h-9 sm:w-9 sm:border-transparent dark:border-slate-700 dark:hover:bg-red-900/20 dark:hover:text-red-300"
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
                    {TIERS.map(option => {
                      const selected = (cat.skillTier || '') === option.value;
                      const Icon = option.Icon;
                      return (
                        <button
                          key={option.value || 'none'}
                          type="button"
                          onClick={() => handleTier(cat.id, option.value)}
                          className={`flex min-h-11 sm:min-h-10 items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-bold transition-all ${
                            selected ? option.selectedClass : option.buttonClass
                          }`}
                        >
                          <Icon size={13} />
                          <span className="truncate">{option.shortLabel}</span>
                        </button>
                      );
                    })}
                  </div>

                </article>
              );
              })}
            </div>

            {showDetailedSettings && selectedCategory && (() => {
              const cat = selectedCategory;
              const rawName = editableCategoryName(cat);
              const name = rawName || `Category ${selectedCategoryIndex + 1}`;
              const tier = getTier(cat.skillTier);
              const categoryFormat = cat.format || defaultFormat;
              const categorySettings = resolveCategorySettings(cat, fallbackSettings);
              const categoryCourtCount = cat.numberOfCourts || defaultCourtCount;
              const categoryCourtNames = joinCourtNames(resolveCategoryCourtNames(cat, categoryCourtCount));
              const categoryCourtNameValue = courtNameDrafts[cat.id] ?? categoryCourtNames;
              const categoryUsesGroups = formatUsesGroups(categoryFormat);
              const categoryUsesAdvancers = formatUsesGroupQualifiers(categoryFormat);
              const categoryUsesKnockout = formatUsesKnockoutSettings(categoryFormat);
              const knockoutSettings = categorySettings.knockoutSettings || {
                pointsPerSet: categorySettings.pointsPerSet,
                numberOfSets: 1,
                deuceRule: 'standard' as DeuceRule,
              };
              const resultLabel = categorySettings.numberOfSets === 2
                ? (categorySettings.allowMatchDraws ? 'no third set' : `${categorySettings.killGamePoints || 3}-point tiebreaker`)
                : categorySettings.numberOfSets === 1 ? 'single set' : `best of ${categorySettings.numberOfSets}`;

              return (
                <article className="mt-4 overflow-hidden rounded-2xl border border-primary-200 bg-white/95 shadow-lg shadow-primary-950/5 dark:border-primary-800/70 dark:bg-slate-900/88">
                  <div className="border-b border-primary-100 bg-primary-50/70 p-4 dark:border-primary-900/50 dark:bg-primary-950/22 sm:p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-primary-700 shadow-sm shadow-primary-900/10 dark:bg-slate-900 dark:text-primary-300">
                          <Settings size={20} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-black uppercase tracking-[0.18em] text-primary-700 dark:text-primary-300">Selected Category Rules</p>
                          <h4 className="mt-1 truncate text-xl font-black text-slate-950 dark:text-slate-100">{name}</h4>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold ${tier.chipClass}`}>
                              <span className={`h-1.5 w-1.5 rounded-full ${tier.indicatorClass}`} />
                              {formatSkillTier(cat.skillTier) || 'No tier'}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {FORMAT_META[categoryFormat]?.label || 'Pool Play'}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {categorySettings.pointsPerSet} pts · {resultLabel}
                            </span>
                            <span className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {categoryCourtCount} court{categoryCourtCount === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5">
                    <div>
                      <h5 className="text-sm font-black text-slate-950 dark:text-slate-100">Lane Setup</h5>
                      <div className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                        <label>
                          <span className={miniLabel}>Format</span>
                          <select
                            value={categoryFormat}
                            onChange={(e) => {
                              const nextFormat = e.target.value as TournamentFormat;
                              const patch: Partial<CategoryConfig> = { format: nextFormat };
                              const settingsPatch: Partial<TournamentSettings> = {};
                              if (!formatUsesGroups(nextFormat)) settingsPatch.numberOfGroups = 0;
                              if (!formatUsesGroupQualifiers(nextFormat)) settingsPatch.pairsAdvancingPerGroup = 1;
                              handleCategoryPatch(cat.id, {
                                ...patch,
                                settings: { ...categorySettings, ...settingsPatch },
                              });
                            }}
                            className={`${controlClass} mt-1.5`}
                          >
                            {SELECTABLE_TOURNAMENT_FORMATS.map((option) => (
                              <option key={option} value={option}>{FORMAT_META[option].label}</option>
                            ))}
                          </select>
                        </label>

                        <label>
                          <span className={miniLabel}>Start time</span>
                          <input
                            type="time"
                            value={cat.startTime || ''}
                            onChange={(e) => handleStartTime(cat.id, e.target.value)}
                            className={`${controlClass} mt-1.5`}
                            aria-label={`${name} start time`}
                          />
                        </label>

                        <label>
                          <span className={miniLabel}>End time</span>
                          <input
                            type="time"
                            value={cat.endTime || ''}
                            onChange={(e) => handleEndTime(cat.id, e.target.value)}
                            className={`${controlClass} mt-1.5`}
                            aria-label={`${name} end time`}
                          />
                        </label>

                        <label>
                          <span className={miniLabel}>Courts</span>
                          <input
                            type="number"
                            min="1"
                            max="12"
                            value={categoryCourtCount}
                            onChange={(e) => {
                              const nextCount = Math.max(1, parseInt(e.target.value) || 1);
                              handleCourtCountChange(cat, nextCount);
                            }}
                            className={`${controlClass} mt-1.5`}
                          />
                        </label>

                        <label className="md:col-span-2 xl:col-span-4">
                          <span className={miniLabel}>Court names</span>
                          <input
                            value={categoryCourtNameValue}
                            onFocus={() => {
                              setCourtNameDrafts(prev => (
                                prev[cat.id] === undefined ? { ...prev, [cat.id]: categoryCourtNames } : prev
                              ));
                            }}
                            onChange={(e) => {
                              const value = e.target.value;
                              setCourtNameDrafts(prev => ({ ...prev, [cat.id]: value }));
                              handleCategoryPatch(cat.id, { courtNames: parseCourtNames(value) });
                            }}
                            onBlur={(e) => handleCourtNamesBlur(cat, e.target.value)}
                            placeholder="Court 1, Court 2"
                            className={`${controlClass} mt-1.5`}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700/70">
                      <h5 className="text-sm font-black text-slate-950 dark:text-slate-100">Group Play</h5>
                      <div className="mt-3 grid gap-3 md:grid-cols-3">
                        <label>
                          <span className={miniLabel}>Group points</span>
                          <select
                            value={categorySettings.pointsPerSet}
                            onChange={(e) => handleSettingsPatch(cat.id, { pointsPerSet: parseInt(e.target.value) || 21 })}
                            className={`${controlClass} mt-1.5`}
                          >
                            {[11, 15, 21].map((points) => <option key={points} value={points}>{points} points</option>)}
                          </select>
                        </label>

                        <label>
                          <span className={miniLabel}>Group sets</span>
                          <select
                            value={categorySettings.numberOfSets}
                            onChange={(e) => {
                              const nextSets = parseInt(e.target.value) || 1;
                              handleSettingsPatch(cat.id, {
                                numberOfSets: nextSets,
                                allowMatchDraws: nextSets === 2 ? (categorySettings.numberOfSets === 2 ? !!categorySettings.allowMatchDraws : true) : false,
                                // Only the 2-game tiebreaker format keeps a kill-game value; switching away drops it.
                                killGamePoints: nextSets === 2 && !categorySettings.allowMatchDraws ? categorySettings.killGamePoints || 3 : undefined,
                              });
                            }}
                            className={`${controlClass} mt-1.5`}
                          >
                            <option value={1}>Single set</option>
                            <option value={2}>2 games</option>
                            <option value={3}>Best of 3</option>
                            <option value={5}>Best of 5</option>
                          </select>
                        </label>

                        {categorySettings.numberOfSets === 2 && (
                          <label>
                            <span className={miniLabel}>2-game result</span>
                            <select
                              value={categorySettings.allowMatchDraws ? 'draw' : 'tiebreaker'}
                              onChange={(e) => handleSettingsPatch(cat.id, {
                                allowMatchDraws: e.target.value === 'draw',
                                killGamePoints: e.target.value === 'draw' ? undefined : categorySettings.killGamePoints || 3,
                              })}
                              className={`${controlClass} mt-1.5`}
                            >
                              <option value="draw">No third set</option>
                              <option value="tiebreaker">Short tiebreaker</option>
                            </select>
                          </label>
                        )}

                        <label>
                          <span className={miniLabel}>Group deuce</span>
                          <select
                            value={categorySettings.deuceRule}
                            onChange={(e) => handleSettingsPatch(cat.id, { deuceRule: e.target.value as DeuceRule })}
                            className={`${controlClass} mt-1.5`}
                          >
                            <option value="standard">Deuce on</option>
                            <option value="no_deuce">No deuce</option>
                          </select>
                        </label>

                        {categorySettings.deuceRule === 'standard' && (
                          <label>
                            <span className={miniLabel}>Group cap</span>
                            <select
                              value={categorySettings.deuceCap || ''}
                              onChange={(e) => handleSettingsPatch(cat.id, { deuceCap: e.target.value ? parseInt(e.target.value) : undefined })}
                              className={`${controlClass} mt-1.5`}
                            >
                              <option value="">Default cap</option>
                              {deuceCapOptions(categorySettings.pointsPerSet).map((cap) => <option key={cap} value={cap}>Until {cap}</option>)}
                            </select>
                          </label>
                        )}

                        {categoryUsesGroups && (
                          <label>
                            <span className={miniLabel}>Groups</span>
                            <select
                              value={categorySettings.numberOfGroups || 0}
                              onChange={(e) => {
                                const nextGroups = parseInt(e.target.value) || 0;
                                const baseQualifiers = Math.max(1, nextGroups || 1) * (categorySettings.pairsAdvancingPerGroup || 1);
                                handleSettingsPatch(cat.id, {
                                  numberOfGroups: nextGroups,
                                  qualifiedTeamsCount: nextGroups > 1 && categorySettings.qualifiedTeamsCount && categorySettings.qualifiedTeamsCount > baseQualifiers
                                    ? categorySettings.qualifiedTeamsCount
                                    : undefined,
                                  wildcardAdvancers: undefined,
                                  placementPlayoffType: nextGroups === 1 ? categorySettings.placementPlayoffType : undefined,
                                });
                              }}
                              className={`${controlClass} mt-1.5`}
                            >
                              <option value={0}>Auto groups</option>
                              {[1, 2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{count} group{count === 1 ? '' : 's'}</option>)}
                            </select>
                          </label>
                        )}

                        {categoryUsesAdvancers && (
                          <label>
                            <span className={miniLabel}>Advance</span>
                            <select
                              value={categorySettings.pairsAdvancingPerGroup || 1}
                              onChange={(e) => {
                                const nextAdvancers = parseInt(e.target.value) || 1;
                                const groupCount = categorySettings.numberOfGroups || 0;
                                const qualifiedTeamsCount = categorySettings.qualifiedTeamsCount;
                                const baseQualifiers = Math.max(1, groupCount || 1) * nextAdvancers;
                                handleSettingsPatch(cat.id, {
                                  pairsAdvancingPerGroup: nextAdvancers,
                                  qualifiedTeamsCount: qualifiedTeamsCount && qualifiedTeamsCount > baseQualifiers ? qualifiedTeamsCount : undefined,
                                  wildcardAdvancers: undefined,
                                });
                              }}
                              className={`${controlClass} mt-1.5`}
                            >
                              <option value={1}>1 per group</option>
                              <option value={2}>2 per group</option>
                            </select>
                          </label>
                        )}

                        {categoryUsesAdvancers && (categorySettings.numberOfGroups || 0) > 1 && (
                          <label>
                            <span className={miniLabel}>Playoff teams</span>
                            <select
                              value={categorySettings.qualifiedTeamsCount || ''}
                              onChange={(e) => {
                                const nextFieldSize = e.target.value ? parseInt(e.target.value) : undefined;
                                const baseQualifiers = (categorySettings.numberOfGroups || 1) * (categorySettings.pairsAdvancingPerGroup || 1);
                                handleSettingsPatch(cat.id, {
                                  qualifiedTeamsCount: nextFieldSize && nextFieldSize > baseQualifiers ? nextFieldSize : undefined,
                                  wildcardAdvancers: undefined,
                                });
                              }}
                              className={`${controlClass} mt-1.5`}
                            >
                              <option value="">Top from each group</option>
                              {playoffFieldSizeOptions(categorySettings.numberOfGroups || 1, categorySettings.pairsAdvancingPerGroup || 1).map((count) => {
                                const baseQualifiers = (categorySettings.numberOfGroups || 1) * (categorySettings.pairsAdvancingPerGroup || 1);
                                const extras = Math.max(0, count - baseQualifiers);
                                return (
                                  <option key={count} value={count}>
                                    {count} teams{extras > 0 ? ` (${extras} best next)` : ''}
                                  </option>
                                );
                              })}
                            </select>
                          </label>
                        )}
                      </div>
                    </div>

                    {categoryUsesKnockout && (
                      <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-700/70">
                        <h5 className="text-sm font-black text-slate-950 dark:text-slate-100">Knockout</h5>
                        <div className="mt-3 grid gap-3 md:grid-cols-3">
                          <label>
                            <span className={miniLabel}>Knockout type</span>
                            <select
                              value={categorySettings.knockoutFormat || 'bracket'}
                              onChange={(e) => {
                                const nextFormat = e.target.value as KnockoutFormat;
                                handleSettingsPatch(cat.id, {
                                  knockoutFormat: nextFormat,
                                  placementPlayoffType: nextFormat === 'bracket' ? categorySettings.placementPlayoffType : undefined,
                                });
                              }}
                              className={`${controlClass} mt-1.5`}
                            >
                              <option value="bracket">Bracket final</option>
                              <option value="round_robin_points">Final pool</option>
                            </select>
                          </label>
                          {(categorySettings.numberOfGroups || 0) === 1 && (categorySettings.knockoutFormat || 'bracket') === 'bracket' && (
                            <label>
                              <span className={miniLabel}>Placement matches</span>
                              <select
                                value={categorySettings.placementPlayoffType || 'bracket'}
                                onChange={(e) => handleSettingsPatch(cat.id, {
                                  placementPlayoffType: e.target.value === 'direct_rank_matches' ? 'direct_rank_matches' : undefined,
                                })}
                                className={`${controlClass} mt-1.5`}
                              >
                                <option value="bracket">Bracket from qualifiers</option>
                                <option value="direct_rank_matches">Rank 1v2 + 3v4</option>
                              </select>
                            </label>
                          )}
                          <label>
                            <span className={miniLabel}>Knockout points</span>
                            <select
                              value={knockoutSettings.pointsPerSet}
                              onChange={(e) => handleKnockoutSettingsPatch(cat.id, { pointsPerSet: parseInt(e.target.value) || 21 })}
                              className={`${controlClass} mt-1.5`}
                            >
                              {[11, 15, 21].map((points) => <option key={points} value={points}>{points} points</option>)}
                            </select>
                          </label>
                          <label>
                            <span className={miniLabel}>Knockout sets</span>
                            <select
                              value={knockoutSettings.numberOfSets}
                              onChange={(e) => handleKnockoutSettingsPatch(cat.id, { numberOfSets: parseInt(e.target.value) || 1 })}
                              className={`${controlClass} mt-1.5`}
                            >
                              <option value={1}>Single set</option>
                              <option value={2}>Best of 2 + tiebreaker</option>
                              <option value={3}>Best of 3</option>
                              <option value={5}>Best of 5</option>
                            </select>
                          </label>
                          <label>
                            <span className={miniLabel}>Knockout deuce</span>
                            <select
                              value={knockoutSettings.deuceRule}
                              onChange={(e) => handleKnockoutSettingsPatch(cat.id, { deuceRule: e.target.value as DeuceRule })}
                              className={`${controlClass} mt-1.5`}
                            >
                              <option value="standard">Deuce on</option>
                              <option value="no_deuce">No deuce</option>
                            </select>
                          </label>
                          {knockoutSettings.deuceRule === 'standard' && (
                            <label>
                              <span className={miniLabel}>Knockout cap</span>
                              <select
                                value={knockoutSettings.deuceCap || ''}
                                onChange={(e) => handleKnockoutSettingsPatch(cat.id, { deuceCap: e.target.value ? parseInt(e.target.value) : undefined })}
                                className={`${controlClass} mt-1.5`}
                              >
                                <option value="">Default cap</option>
                                {deuceCapOptions(knockoutSettings.pointsPerSet).map((cap) => <option key={cap} value={cap}>Until {cap}</option>)}
                              </select>
                            </label>
                          )}
                        </div>
                        {canOfferPlate(categoryFormat, categorySettings.knockoutFormat) && (
                          <PlateSettingsFields
                            compact
                            idPrefix={`plate-${cat.id}`}
                            value={plateFormFromKnockout(categorySettings.knockoutSettings)}
                            onChange={(form) => handlePlateChange(cat.id, form)}
                            advancingPerGroup={Math.max(1, categorySettings.pairsAdvancingPerGroup || 1)}
                            wildcardAdvancers={categorySettings.wildcardAdvancers || 0}
                            teamCount={teamCounts?.[cat.id]}
                            groupCount={categorySettings.numberOfGroups || 0}
                          />
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })()}
          </>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
          <Sparkles size={13} />
          Quick Add
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_QUICK_ADD.filter(q => !names.includes(normalizeName(q.name))).map(q => {
            const tier = getTier(q.skillTier);
            return (
              <button
                key={q.name}
                type="button"
                onClick={() => handleAdd(q.name, q.skillTier ?? '')}
                className={`inline-flex min-h-11 sm:min-h-10 items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-semibold transition-all hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${tier.chipClass}`}
              >
                <Plus size={14} aria-hidden="true" />
                {q.name}
              </button>
            );
          })}
          {CATEGORY_QUICK_ADD.every(q => names.includes(normalizeName(q.name))) && (
            <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
              <Check size={13} className="text-emerald-500" />
              All quick adds are in use
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
