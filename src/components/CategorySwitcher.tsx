import { useNavigate, useParams, useLocation, useSearchParams } from 'react-router-dom';
import { Clock, Layers, LayoutDashboard, UsersRound } from 'lucide-react';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { Tournament } from '../types';
import { HorizontalScroller } from './common/HorizontalScroller';
import { HIDE_CATEGORY_SWITCHER_ON, KNOWN_SUFFIXES } from '../navigation/routes';
import { CATEGORY_ONLY_PAGES } from '../navigation/phase';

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
  const [searchParams] = useSearchParams();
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

  const pathParts = location.pathname.split('/');
  const lastPart = pathParts[pathParts.length - 1];
  const pageSuffix = KNOWN_SUFFIXES.has(lastPart) ? lastPart : 'dashboard';
  if (HIDE_CATEGORY_SWITCHER_ON.has(pageSuffix)) return null;

  const parent = tournaments[parentId];
  const activeCategories = parent?.tournyStyleCategories?.filter(c => c.isActive) || [];
  const totalPairs = children.reduce((sum, child) => sum + getPairsByTournament(child.id).length, 0);

  // The Teams page shows one category at a time and keeps it in `?cat=` (or a legacy `?category=`), so
  // here the switcher reads and writes that query instead of the route id, and has no "Overview".
  const onTeams = pageSuffix === 'registration';
  const sortedChildren = onTeams
    ? [...children].sort((a, b) => (a.categoryLabel || '').localeCompare(b.categoryLabel || ''))
    : children;
  const linkedCat = searchParams.get('cat') || '';
  const linkedCategoryId = searchParams.get('category') || '';
  const teamsSelectedId = onTeams
    ? (sortedChildren.find((c) => c.id === linkedCat) ?? sortedChildren.find((c) => linkedCategoryId && c.categoryId === linkedCategoryId) ?? sortedChildren[0])?.id
    : undefined;
  const isSelected = (childId: string) => (onTeams ? teamsSelectedId === childId : id === childId);

  const handleSwitch = (targetId: string) => {
    if (onTeams && targetId !== parentId) {
      const next = new URLSearchParams(searchParams);
      next.set('cat', targetId);
      next.delete('category');
      navigate(`/tournament/${parentId}/registration?${next.toString()}`, { replace: true });
      return;
    }
    // The Overview has no groups, matches or courts of its own: from a per-category page it opens Today.
    const suffix = targetId === parentId && CATEGORY_ONLY_PAGES.has(pageSuffix) ? 'dashboard' : pageSuffix;
    navigate(`/tournament/${targetId}/${suffix}`);
  };

  if (variant === 'mobile') {
    return (
      <div className="border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
        <HorizontalScroller label="Categories" innerClassName="flex items-center gap-2 px-0.5 py-0.5" fadeFrom="from-white">
          {!onTeams && <button
            type="button"
            onClick={() => handleSwitch(parentId)}
            aria-pressed={id === parentId}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
              id === parentId
                ? 'border-primary-300 bg-primary-50 text-primary-700 shadow-sm ring-1 ring-primary-100 dark:border-primary-700 dark:bg-primary-900/30 dark:text-primary-300 dark:ring-primary-800/60'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-slate-100'
            }`}
          >
            <LayoutDashboard size={16} aria-hidden="true" />
            Overview
          </button>}

          {sortedChildren.map(child => {
            const pairCount = getPairsByTournament(child.id).length;
            const isActive = isSelected(child.id);

            return (
              <button
                key={child.id}
                type="button"
                onClick={() => handleSwitch(child.id)}
                aria-pressed={isActive}
                className={`inline-flex min-h-11 max-w-[220px] shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                  isActive
                    ? 'border-primary-300 bg-primary-50 text-primary-700 shadow-sm ring-1 ring-primary-100 dark:border-primary-700 dark:bg-primary-900/30 dark:text-primary-300 dark:ring-primary-800/60'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-slate-100'
                }`}
              >
                <Layers size={16} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{child.categoryLabel || 'Category'}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                  isActive
                    ? 'bg-primary-100 text-primary-700 dark:bg-primary-800 dark:text-primary-200'
                    : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-300'
                }`}>
                  {pairCount}
                </span>
              </button>
            );
          })}
        </HorizontalScroller>
      </div>
    );
  }

  return (
    <section className="shrink-0 border-b border-slate-100 px-3 py-3 dark:border-slate-800">
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">Categories</p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {children.length} categories · {totalPairs} teams
          </p>
        </div>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 text-primary-600 ring-1 ring-primary-100 dark:bg-primary-900/25 dark:text-primary-300 dark:ring-primary-800/60">
          <Layers size={15} />
        </span>
      </div>

      <div className="max-h-56 space-y-1 overflow-y-auto pr-1">
        {!onTeams && <button
          type="button"
          onClick={() => handleSwitch(parentId)}
          aria-pressed={id === parentId}
          className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
            id === parentId
              ? 'bg-primary-50 text-primary-700 shadow-sm ring-1 ring-primary-100 dark:bg-primary-900/30 dark:text-primary-300 dark:ring-primary-800/60'
              : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
          }`}
        >
          <LayoutDashboard size={16} className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">Overview</span>
        </button>}

        {sortedChildren.map(child => {
          const cat = activeCategories.find(c => c.id === child.categoryId);
          const pairCount = getPairsByTournament(child.id).length;
          const isActive = isSelected(child.id);
          const tierLabel = cat?.skillTier
            ? cat.skillTier === 'beginner_plus' ? 'Beginner+' : cat.skillTier[0].toUpperCase() + cat.skillTier.slice(1)
            : 'Category';
          const startTime = cat?.startTime;

          return (
            <button
              key={child.id}
              type="button"
              onClick={() => handleSwitch(child.id)}
              aria-pressed={isActive}
              className={`group flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                isActive
                  ? 'bg-primary-50 text-primary-700 shadow-sm ring-1 ring-primary-100 dark:bg-primary-900/30 dark:text-primary-200 dark:ring-primary-800/60'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-slate-100'
              }`}
            >
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                isActive
                  ? 'bg-white text-primary-700 shadow-sm dark:bg-primary-950/40 dark:text-primary-200'
                  : 'bg-slate-100 text-slate-500 group-hover:bg-white dark:bg-slate-800 dark:text-slate-400 dark:group-hover:bg-slate-700'
              }`}>
                <Layers size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{child.categoryLabel || 'Category'}</span>
                <span className={`mt-0.5 flex items-center gap-1 text-[10px] font-medium ${
                  isActive ? 'text-primary-600/75 dark:text-primary-200/75' : 'text-slate-400 dark:text-slate-500'
                }`}>
                  <UsersRound size={11} />
                  {pairCount} pair{pairCount === 1 ? '' : 's'} · {tierLabel}
                  {startTime && (
                    <>
                      <Clock size={11} className="ml-1" />
                      {startTime}
                    </>
                  )}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
