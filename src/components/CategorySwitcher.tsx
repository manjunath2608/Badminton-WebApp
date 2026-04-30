import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Layers, LayoutDashboard, UsersRound } from 'lucide-react';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { Tournament } from '../types';

interface CategorySwitcherProps {
  variant?: 'sidebar' | 'mobile';
}

/**
 * Category navigation for Tourny Style tournaments.
 * Sidebar uses a vertical list; mobile uses compact horizontal chips.
 */
export function CategorySwitcher({ variant = 'sidebar' }: CategorySwitcherProps) {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const tournaments = useTournamentStore((s) => s.tournaments);
  const getChildTournaments = useTournamentStore((s) => s.getChildTournaments);
  const { getPairsByTournament } = usePairStore();

  if (!id) return null;

  const current = tournaments[id];
  if (!current) return null;

  let parentId: string;
  let children: Tournament[];

  if (current.parentTournamentId) {
    parentId = current.parentTournamentId;
    children = getChildTournaments(parentId);
  } else if (current.tournyStyleEnabled && current.childTournamentIds?.length) {
    parentId = current.id;
    children = getChildTournaments(current.id);
  } else {
    return null;
  }

  if (children.length === 0) return null;

  const knownSuffixes = new Set([
    'dashboard', 'registration', 'groups', 'knockout', 'courts',
    'stats', 'announcements', 'share', 'history', 'setup',
  ]);
  const hiddenOn = new Set(['setup', 'share', 'history']);
  const pathParts = location.pathname.split('/');
  const lastPart = pathParts[pathParts.length - 1];
  const pageSuffix = knownSuffixes.has(lastPart) ? lastPart : 'dashboard';
  if (hiddenOn.has(pageSuffix)) return null;

  const parent = tournaments[parentId];
  const activeCategories = parent?.tournyStyleCategories?.filter(c => c.isActive) || [];
  const totalPairs = children.reduce((sum, child) => sum + getPairsByTournament(child.id).length, 0);

  const handleSwitch = (targetId: string) => {
    navigate(`/tournament/${targetId}/${pageSuffix}`);
  };

  if (variant === 'mobile') {
    return (
      <div className="border-b border-slate-200/70 bg-white/82 px-3 py-2 backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/82">
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scrollbar-hide">
          <button
            onClick={() => handleSwitch(parentId)}
            className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-all ${
              id === parentId
                ? 'border-primary-300 bg-primary-50 text-primary-700 dark:border-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <LayoutDashboard size={15} />
            Overview
          </button>

          {children.map(child => {
            const pairCount = getPairsByTournament(child.id).length;
            const isActive = id === child.id;

            return (
              <button
                key={child.id}
                onClick={() => handleSwitch(child.id)}
                className={`inline-flex min-h-10 max-w-[220px] shrink-0 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-all ${
                  isActive
                    ? 'border-primary-300 bg-primary-50 text-primary-700 dark:border-primary-700 dark:bg-primary-900/30 dark:text-primary-300'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Layers size={15} className="shrink-0" />
                <span className="truncate">{child.categoryLabel || 'Category'}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${
                  isActive
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-800 dark:text-primary-200'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300'
                }`}>
                  {pairCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <section className="border-b border-slate-100 px-3 py-3 dark:border-slate-700">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">Categories</p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {children.length} lanes · {totalPairs} teams
          </p>
        </div>
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-900/25 dark:text-primary-300">
          <Layers size={15} />
        </span>
      </div>

      <div className="space-y-1">
        <button
          onClick={() => handleSwitch(parentId)}
          className={`flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition-all ${
            id === parentId
              ? 'bg-primary-50 text-primary-700 shadow-sm shadow-primary-100/60 dark:bg-primary-900/30 dark:text-primary-300'
              : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <LayoutDashboard size={16} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">Overview</span>
        </button>

        {children.map(child => {
          const cat = activeCategories.find(c => c.id === child.categoryId);
          const pairCount = getPairsByTournament(child.id).length;
          const isActive = id === child.id;
          const tierLabel = cat?.skillTier
            ? cat.skillTier === 'beginner_plus' ? 'Beginner+' : cat.skillTier[0].toUpperCase() + cat.skillTier.slice(1)
            : 'Category';

          return (
            <button
              key={child.id}
              onClick={() => handleSwitch(child.id)}
              className={`group flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left transition-all ${
                isActive
                  ? 'bg-slate-900 text-white shadow-sm shadow-slate-900/10 dark:bg-primary-900/45 dark:text-primary-100'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                isActive
                  ? 'bg-white/14 text-white'
                  : 'bg-slate-100 text-slate-500 group-hover:bg-white dark:bg-slate-800 dark:text-slate-400 dark:group-hover:bg-slate-700'
              }`}>
                <Layers size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{child.categoryLabel || 'Category'}</span>
                <span className={`mt-0.5 flex items-center gap-1 text-[10px] font-medium ${
                  isActive ? 'text-white/70' : 'text-slate-400 dark:text-slate-500'
                }`}>
                  <UsersRound size={11} />
                  {pairCount} pair{pairCount === 1 ? '' : 's'} · {tierLabel}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
