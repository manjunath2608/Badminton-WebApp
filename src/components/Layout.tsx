import { Outlet, NavLink, useParams, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { LayoutDashboard, Users, Grid3X3, Trophy, Timer, BarChart3, Settings, ChevronLeft, Share2, History, Monitor, LogOut, Megaphone, UserCircle, type LucideIcon } from 'lucide-react';
import { formatTournamentStatus } from '../utils/formatters';
import { TournamentStepper } from './TournamentStepper';
import { ToastContainer } from './common/Toast';
import { BottomNav } from './BottomNav';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import { NotificationBell } from './NotificationBell';
import { useSyncStatus } from './FirebaseSyncProvider';
import { useAuth } from './AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { APP_VERSION } from '../version';
import { ROLE_PERMISSIONS } from '../types/auth';
import { useMatchNotifications } from '../hooks/useMatchNotifications';
import { CategorySwitcher } from './CategorySwitcher';
import { AppBackground } from './AppBackground';
import { deriveTournamentStatus, shouldSyncDerivedTournamentStatus } from '../utils/tournamentProgress';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';
import type { TournamentStatus } from '../types';

const navItems: { to: string; label: string; icon: LucideIcon; adminOnly?: boolean; shareOnly?: boolean }[] = [
  { to: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: 'registration', label: 'Teams', icon: Users },
  { to: 'groups', label: 'Groups', icon: Grid3X3 },
  { to: 'knockout', label: 'Knockout', icon: Trophy },
  { to: 'courts', label: 'Courts', icon: Timer },
  { to: 'stats', label: 'Stats', icon: BarChart3 },
  { to: 'announcements', label: 'Announcements', icon: Megaphone },
  { to: 'share', label: 'Share', icon: Share2, shareOnly: true },
  { to: 'history', label: 'History', icon: History },
  { to: 'setup', label: 'Advanced Settings', icon: Settings, adminOnly: true },
];

const NAV_ITEM_BASE = 'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150';
const NAV_ITEM_INACTIVE = 'text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200';

export function Layout() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => (id ? s.tournaments[id] : undefined));
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const groupsRecord = useGroupStore((s) => s.groups);
  const matchesRecord = useMatchStore((s) => s.matches);
  const pairsRecord = usePairStore((s) => s.pairs);
  const syncStatus = useSyncStatus();
  const { user, appUser, signOut, isConfigured } = useAuth();
  const { canEditSettings, canShareTournament } = usePermissions();

  // Auto-trigger match notifications for admin/editor users
  useMatchNotifications(id || '');

  const groups = tournament
    ? Object.values(groupsRecord).filter((group) => group.tournamentId === tournament.id)
    : [];
  const matches = tournament
    ? Object.values(matchesRecord).filter((match) => match.tournamentId === tournament.id)
    : [];
  const pairs = tournament
    ? Object.values(pairsRecord).filter((pair) => pair.tournamentId === tournament.id && pair.isActive)
    : [];
  const displayStatus = tournament
    ? deriveTournamentStatus(tournament, groups, matches, pairs)
    : undefined;
  const configuredAdvancersPerGroup = tournament?.settings.pairsAdvancingPerGroup || 1;
  const knockoutAdvancersPerGroup = groups.length === 1
    ? Math.max(2, configuredAdvancersPerGroup)
    : configuredAdvancersPerGroup;
  const knockoutGate = tournament
    ? getKnockoutStageGate(tournament, groups, matches, pairs, knockoutAdvancersPerGroup)
    : { allowed: false, reason: 'Tournament unavailable' };

  useEffect(() => {
    if (!tournament || !displayStatus) return;
    if (shouldSyncDerivedTournamentStatus(tournament, displayStatus)) {
      setTournamentStatus(tournament.id, displayStatus);
    }
  }, [displayStatus, setTournamentStatus, tournament]);

  if (!tournament) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-800 dark:text-slate-200 mb-2">Tournament not found</h2>
          <button onClick={() => navigate('/')} className="text-primary-600 hover:text-primary-700 font-medium">Go back to home</button>
        </div>
      </div>
    );
  }

  const statusColors: Record<string, string> = {
    setup: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300', registration: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400',
    group_stage: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400', knockout: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400',
    completed: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const roleInfo = appUser ? ROLE_PERMISSIONS[appUser.role] : null;
  const visibleNavItems = navItems.filter(item => (
    (!item.adminOnly || canEditSettings)
    && (!item.shareOnly || canShareTournament)
  ));
  const primaryNavItems = visibleNavItems.filter(item => item.to === 'dashboard');
  const secondaryNavItems = visibleNavItems.filter(item => item.to !== 'dashboard');
  const lockedStepReasons: Partial<Record<TournamentStatus, string>> = {
    ...(!knockoutGate.allowed ? { knockout: knockoutGate.reason || 'Finish group stage first' } : {}),
    ...((displayStatus || tournament.status) !== 'completed' ? { completed: 'Complete the tournament first' } : {}),
  };
  const getNavLockReason = (to: string) => (to === 'knockout' && !knockoutGate.allowed ? knockoutGate.reason : undefined);

  return (
    <div className="min-h-screen relative">
      <AppBackground />
      {/* Mobile top bar — transparent so AppBackground shows through */}
      <div className="lg:hidden fixed top-0 left-0 right-0 safe-top-bar backdrop-blur-md border-b border-slate-200/40 dark:border-slate-700/40 z-40 flex items-end px-4 pb-2">
        <button onClick={() => navigate('/')} className="p-1.5 -ml-1.5 text-slate-500 dark:text-slate-400">
          <ChevronLeft size={20} />
        </button>
        <span className="ml-2 font-semibold text-slate-800 dark:text-slate-200 truncate flex-1">{tournament.name}</span>
        <NotificationBell />
        <button onClick={() => navigate('/profile')} className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors" title="Profile">
          {appUser?.photoURL ? (
            <img src={appUser.photoURL} alt="" className="w-5 h-5 rounded-full object-cover border border-slate-200 dark:border-slate-700" referrerPolicy="no-referrer" />
          ) : (
            <UserCircle size={18} />
          )}
        </button>
        <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ml-1 ${statusColors[displayStatus || tournament.status] || ''}`}>
          {formatTournamentStatus(displayStatus || tournament.status)}
        </span>
      </div>

      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed top-0 left-0 h-full w-64 bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-700/80 z-50 shadow-none flex-col">
        <div className="p-5 border-b border-slate-100 dark:border-slate-700">
          <button onClick={() => navigate('/')} className="flex items-center gap-2 text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 text-sm mb-3">
            <ChevronLeft size={16} /> All Tournaments
          </button>
          <div className="flex items-center justify-between">
            <h1 className="font-bold text-slate-900 dark:text-slate-100 truncate">{tournament.name}</h1>
            <NotificationBell />
          </div>
          <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium mt-1 ${statusColors[displayStatus || tournament.status] || ''}`}>
            {formatTournamentStatus(displayStatus || tournament.status)}
          </span>
        </div>

        {/* Tournament Progress Stepper */}
        <div className="border-b border-slate-100 dark:border-slate-700">
          <TournamentStepper
            status={displayStatus || tournament.status}
            tournamentId={tournament.id}
            parentTournamentId={tournament.parentTournamentId}
            categoryId={tournament.categoryId}
            canEditSettings={canEditSettings}
            lockedSteps={lockedStepReasons}
          />
        </div>

        <nav className="shrink-0 border-b border-slate-100 p-3 dark:border-slate-700">
          {primaryNavItems.map((item) => (
            <NavLink key={item.to} to={`/tournament/${id}/${item.to}`}
              className={({ isActive }) => `${NAV_ITEM_BASE} ${isActive ? 'bg-primary-50 text-primary-700 shadow-sm shadow-primary-100/50 dark:bg-primary-900/30 dark:text-primary-400' : NAV_ITEM_INACTIVE}`}>
              <item.icon size={18} />{item.label}
            </NavLink>
          ))}
        </nav>

        {/* Category Switcher for Tourny Style tournaments */}
        <CategorySwitcher variant="sidebar" />

        <nav className="min-h-0 flex-1 p-3 space-y-0.5 overflow-y-auto">
          {secondaryNavItems.map((item) => (
            (() => {
              const lockReason = getNavLockReason(item.to);
              if (lockReason) {
                return (
                  <button
                    key={item.to}
                    type="button"
                    disabled
                    title={lockReason}
                    className={`${NAV_ITEM_BASE} w-full cursor-not-allowed text-left text-slate-300 dark:text-slate-600`}
                  >
                    <item.icon size={18} />{item.label}
                  </button>
                );
              }

              return (
                <NavLink key={item.to} to={`/tournament/${id}/${item.to}`}
                  className={({ isActive }) => `${NAV_ITEM_BASE} ${isActive ? 'bg-primary-50 text-primary-700 shadow-sm shadow-primary-100/50 dark:bg-primary-900/30 dark:text-primary-400' : NAV_ITEM_INACTIVE}`}>
                  <item.icon size={18} />{item.label}
                </NavLink>
              );
            })()
          ))}
          {/* Scoreboard link (opens in new context) */}
          <a
            href={`#/tournament/${id}/scoreboard`}
            target="_blank"
            rel="noopener noreferrer"
            className={`${NAV_ITEM_BASE} ${NAV_ITEM_INACTIVE}`}
          >
            <Monitor size={18} /> Spectator View
          </a>

          {/* ── Account section (extends the same nav style) ── */}
          {isConfigured && (appUser || user) && (
            <>
              <div className="pt-3 pb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Account
              </div>
              <button
                onClick={() => navigate('/profile')}
                className={`${NAV_ITEM_BASE} ${NAV_ITEM_INACTIVE} w-full text-left`}
              >
                {appUser?.photoURL || user?.photoURL ? (
                  <img src={appUser?.photoURL || user?.photoURL || ''} alt="" className="w-[18px] h-[18px] rounded-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <UserCircle size={18} />
                )}
                <span className="truncate">{appUser?.displayName || user?.displayName || 'Profile'}</span>
                {roleInfo?.label && <span className="ml-auto text-[10px] text-slate-400 dark:text-slate-500">{roleInfo.label}</span>}
              </button>
              <button
                onClick={handleSignOut}
                className={`${NAV_ITEM_BASE} ${NAV_ITEM_INACTIVE} w-full text-left`}
              >
                <LogOut size={18} /> Sign out
              </button>
            </>
          )}
        </nav>

        {/* Compact footer: theme + version (no user card, no sync card) */}
        <div className="shrink-0 p-3 border-t border-slate-100 dark:border-slate-700 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SyncStatusIndicator status={syncStatus} compact />
            <span className="text-[10px] text-slate-400 dark:text-slate-500 truncate">v{APP_VERSION}</span>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="lg:ml-64 lg:pt-0 lg:pb-0 min-h-screen safe-main-offset">
        {/* Mobile Category Switcher (hidden on desktop since it's in sidebar) */}
        <div className="lg:hidden border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          <CategorySwitcher variant="mobile" />
        </div>
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto animate-fadeIn"><Outlet /></div>
      </main>

      {/* Mobile bottom navigation */}
      <BottomNav />

      <ToastContainer />
    </div>
  );
}
