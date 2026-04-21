import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { Badge } from './common/Badge';
import { formatTournamentStatus } from '../utils/formatters';
import { Tournament } from '../types';

/**
 * Horizontal tab bar for switching between category child tournaments.
 * Displayed below the TournamentStepper when the current tournament
 * is a parent with Tourny Style, or a child (shows siblings).
 */
export function CategorySwitcher() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const tournaments = useTournamentStore((s) => s.tournaments);
  const getChildTournaments = useTournamentStore((s) => s.getChildTournaments);
  const { getPairsByTournament } = usePairStore();

  if (!id) return null;

  const current = tournaments[id];
  if (!current) return null;

  // Determine parent and children
  let parentId: string;
  let children: Tournament[];

  if (current.parentTournamentId) {
    // Current is a child — show siblings
    parentId = current.parentTournamentId;
    children = getChildTournaments(parentId);
  } else if (current.tournyStyleEnabled && current.childTournamentIds?.length) {
    // Current is a parent
    parentId = current.id;
    children = getChildTournaments(current.id);
  } else {
    return null; // Not a Tourny Style tournament
  }

  if (children.length === 0) return null;

  // Determine the current page suffix (e.g., "dashboard", "registration", "groups")
  // Guard: if URL is just `/tournament/{id}` the last segment is the UUID — default to dashboard.
  const KNOWN_SUFFIXES = new Set([
    'dashboard', 'registration', 'groups', 'knockout', 'courts',
    'stats', 'announcements', 'share', 'history', 'setup',
  ]);
  // Hide switcher entirely on pages that don't make sense per-category
  const HIDDEN_ON = new Set(['setup', 'share', 'history']);
  const pathParts = location.pathname.split('/');
  const lastPart = pathParts[pathParts.length - 1];
  const pageSuffix = KNOWN_SUFFIXES.has(lastPart) ? lastPart : 'dashboard';
  if (HIDDEN_ON.has(pageSuffix)) return null;

  const handleSwitch = (targetId: string) => {
    navigate(`/tournament/${targetId}/${pageSuffix}`);
  };

  const parent = tournaments[parentId];
  const activeCategories = parent?.tournyStyleCategories?.filter(c => c.isActive) || [];

  return (
    <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-700">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-1.5 px-1">
        Categories
      </div>
      <div className="flex gap-1 overflow-x-auto pb-0.5 scrollbar-hide">
        {/* "All" tab — goes to parent overview */}
        <button
          onClick={() => handleSwitch(parentId)}
          className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
            id === parentId
              ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400'
              : 'bg-slate-50 text-slate-500 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
          }`}
        >
          Overview
        </button>

        {children.map(child => {
          const cat = activeCategories.find(c => c.id === child.categoryId);
          const pairCount = getPairsByTournament(child.id).length;
          const isActive = id === child.id;

          return (
            <button
              key={child.id}
              onClick={() => handleSwitch(child.id)}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                isActive
                  ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400'
                  : 'bg-slate-50 text-slate-500 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
              }`}
            >
              <span className="text-xs">{cat?.emoji || '🏸'}</span>
              <span className="truncate max-w-[100px]">{child.categoryLabel || 'Category'}</span>
              {pairCount > 0 && (
                <span className={`text-[9px] px-1 py-0.5 rounded-full leading-none ${
                  isActive
                    ? 'bg-primary-200 text-primary-800 dark:bg-primary-800 dark:text-primary-300'
                    : 'bg-slate-200 text-slate-600 dark:bg-slate-600 dark:text-slate-300'
                }`}>
                  {pairCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
