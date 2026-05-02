import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { LayoutDashboard, Users, Grid3X3, Trophy, BarChart3, Timer, Settings, MoreHorizontal, Share2, History, Megaphone, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { usePermissions } from '../hooks/usePermissions';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';

const navItems = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, path: '' },
  { key: 'registration', label: 'Teams', icon: Users, path: '/registration' },
  { key: 'groups', label: 'Groups', icon: Grid3X3, path: '/groups' },
  { key: 'knockout', label: 'Knockout', icon: Trophy, path: '/knockout' },
  { key: 'stats', label: 'Stats', icon: BarChart3, path: '/stats' },
];

const allMoreItems: { key: string; label: string; icon: LucideIcon; path: string; adminOnly?: boolean; shareOnly?: boolean }[] = [
  { key: 'courts', label: 'Courts', icon: Timer, path: '/courts' },
  { key: 'announcements', label: 'Announcements', icon: Megaphone, path: '/announcements' },
  { key: 'share', label: 'Share', icon: Share2, path: '/share', shareOnly: true },
  { key: 'history', label: 'History', icon: History, path: '/history' },
  { key: 'setup', label: 'Advanced Settings', icon: Settings, path: '/setup', adminOnly: true },
];

export function BottomNav() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [showMore, setShowMore] = useState(false);
  const { canEditSettings, canShareTournament } = usePermissions();
  const tournament = useTournamentStore((s) => id ? s.tournaments[id] : undefined);
  const groupsRecord = useGroupStore((s) => s.groups);
  const matchesRecord = useMatchStore((s) => s.matches);
  const pairsRecord = usePairStore((s) => s.pairs);

  if (!id) return null;

  const basePath = `/tournament/${id}`;
  const currentPath = location.pathname.replace(basePath, '') || '';
  const moreItems = allMoreItems.filter(item => (
    (!item.adminOnly || canEditSettings)
    && (!item.shareOnly || canShareTournament)
  ));
  const groups = tournament
    ? Object.values(groupsRecord).filter((group) => group.tournamentId === tournament.id)
    : [];
  const matches = tournament
    ? Object.values(matchesRecord).filter((match) => match.tournamentId === tournament.id)
    : [];
  const pairs = tournament
    ? Object.values(pairsRecord).filter((pair) => pair.tournamentId === tournament.id && pair.isActive)
    : [];
  const configuredAdvancersPerGroup = tournament?.settings.pairsAdvancingPerGroup || 1;
  const knockoutAdvancersPerGroup = groups.length === 1
    ? Math.max(2, configuredAdvancersPerGroup)
    : configuredAdvancersPerGroup;
  const knockoutGate = tournament
    ? getKnockoutStageGate(tournament, groups, matches, pairs, knockoutAdvancersPerGroup)
    : { allowed: false, reason: 'Tournament unavailable' };

  return (
    <>
      {/* More menu overlay */}
      {showMore && (
        <div className="fixed inset-0 z-40 lg:hidden" onClick={() => setShowMore(false)}>
          <div className="absolute right-3 bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 py-2 min-w-[160px] animate-fadeIn" style={{ bottom: 'calc(4rem + env(safe-area-inset-bottom, 0px))' }}>
            {moreItems.map(item => (
              <button
                key={item.key}
                onClick={() => { navigate(`${basePath}${item.path}`); setShowMore(false); }}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-sm font-medium transition-colors ${
                  currentPath === item.path
                    ? 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <item.icon size={18} />
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bottom navigation bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-50 lg:hidden bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 safe-area-pb">
        <div className="flex items-center justify-around h-16">
          {navItems.map(item => {
            const isActive = currentPath === item.path;
            const lockReason = item.key === 'knockout' && !knockoutGate.allowed ? knockoutGate.reason : undefined;
            return (
              <button
                key={item.key}
                disabled={!!lockReason}
                title={lockReason || item.label}
                onClick={() => navigate(`${basePath}${item.path}`)}
                className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors ${
                  lockReason
                    ? 'cursor-not-allowed text-slate-300 dark:text-slate-700'
                    : isActive
                    ? 'text-primary-600 dark:text-primary-400'
                    : 'text-slate-400 dark:text-slate-500'
                }`}
              >
                <item.icon size={20} strokeWidth={isActive ? 2.5 : 2} />
                <span className={`text-[10px] ${isActive ? 'font-semibold' : 'font-medium'}`}>{item.label}</span>
              </button>
            );
          })}
          {/* More button */}
          <button
            onClick={() => setShowMore(!showMore)}
            className={`flex flex-col items-center justify-center gap-0.5 flex-1 h-full transition-colors ${
              moreItems.some(i => currentPath === i.path) || showMore
                ? 'text-primary-600 dark:text-primary-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            <MoreHorizontal size={20} />
            <span className="text-[10px] font-medium">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
