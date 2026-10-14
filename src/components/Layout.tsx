import { Outlet, NavLink, useParams, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { LayoutDashboard, Users, Grid3X3, Trophy, Timer, BarChart3, Settings, ChevronLeft, Share2, History, Monitor, LogOut, Megaphone, UserCircle, Gauge, type LucideIcon } from 'lucide-react';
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
import { useAutoAcceptRegistrations } from '../hooks/useAutoAcceptRegistrations';
import { CategorySwitcher } from './CategorySwitcher';
import { useShareLinks } from '../hooks/useShareLinks';
import { AppBackground } from './AppBackground';
import { deriveTournamentStatus, shouldSyncDerivedTournamentStatus } from '../utils/tournamentProgress';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';
import { getSyncStatusLabel } from '../utils/syncStatus';
import type { TournamentStatus } from '../types';

type NavItem = { to: string; label: string; icon: LucideIcon; adminOnly?: boolean; shareOnly?: boolean };

const navItems: NavItem[] = [
  { to: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: 'operations', label: 'Ops', icon: Gauge },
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

const PRIMARY_NAV_KEYS = new Set(['dashboard', 'operations']);
const TOURNAMENT_NAV_KEYS = new Set(['registration', 'groups', 'knockout', 'courts']);
const NAV_ITEM_BASE = 'group relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-950';
const NAV_ITEM_ACTIVE = 'bg-primary-50 text-primary-800 ring-1 ring-primary-200/80 before:absolute before:left-0 before:top-2.5 before:bottom-2.5 before:w-[3px] before:rounded-full before:bg-primary-600';
const NAV_ITEM_INACTIVE = 'text-slate-600 ring-1 ring-transparent hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100';
const NAV_ITEM_DISABLED = 'w-full cursor-not-allowed justify-start text-left text-slate-300 ring-1 ring-transparent dark:text-slate-600';
const NAV_SECTION_LABEL = 'px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-500';

export function Layout() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => (id ? s.tournaments[id] : undefined));
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const groupsRecord = useGroupStore((s) => s.groups);
  const matchesRecord = useMatchStore((s) => s.matches);
  const pairsRecord = usePairStore((s) => s.pairs);
  const syncStatus = useSyncStatus();
  const syncStatusLabel = getSyncStatusLabel(syncStatus);
  const { user, appUser, signOut, isConfigured } = useAuth();
  const { canEditSettings, canShareTournament } = usePermissions();

  const { links: publicLinks } = useShareLinks(id);

  // Auto-trigger match notifications for admin/editor users
  useMatchNotifications(id || '');
  useAutoAcceptRegistrations(id);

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
    setup: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300', registration: 'bg-blue-50 text-blue-800 dark:bg-blue-900/40 dark:text-blue-400',
    group_stage: 'bg-amber-50 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400', knockout: 'bg-purple-50 text-purple-800 dark:bg-purple-900/40 dark:text-purple-400',
    completed: 'bg-green-50 text-green-800 dark:bg-green-900/40 dark:text-green-400',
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
  const primaryNavItems = visibleNavItems.filter(item => PRIMARY_NAV_KEYS.has(item.to));
  const tournamentNavItems = visibleNavItems.filter(item => TOURNAMENT_NAV_KEYS.has(item.to));
  const toolsNavItems = visibleNavItems.filter(item => !PRIMARY_NAV_KEYS.has(item.to) && !TOURNAMENT_NAV_KEYS.has(item.to));
  const lockedStepReasons: Partial<Record<TournamentStatus, string>> = {
    ...(!knockoutGate.allowed ? { knockout: knockoutGate.reason || 'Finish group stage first' } : {}),
    ...((displayStatus || tournament.status) !== 'completed' ? { completed: 'Complete the tournament first' } : {}),
  };
  const getNavLockReason = (to: string) => (to === 'knockout' && !knockoutGate.allowed ? knockoutGate.reason : undefined);
  const renderNavItem = (item: NavItem, compact = false) => {
    const Icon = item.icon;
    const lockReason = getNavLockReason(item.to);
    const compactClass = compact ? 'min-h-16 flex-col justify-center gap-1.5 px-2 py-3 text-center' : '';

    if (lockReason) {
      return (
        <button
          key={item.to}
          type="button"
          disabled
          aria-disabled="true"
          title={lockReason}
          className={`${NAV_ITEM_BASE} ${compactClass} ${NAV_ITEM_DISABLED}`}
        >
          <Icon size={18} className="shrink-0" />
          <span className="truncate">{item.label}</span>
        </button>
      );
    }

    return (
      <NavLink
        key={item.to}
        to={`/tournament/${id}/${item.to}`}
        className={({ isActive }) => `${NAV_ITEM_BASE} ${compactClass} ${isActive ? NAV_ITEM_ACTIVE : NAV_ITEM_INACTIVE}`}
      >
        <Icon size={18} className="shrink-0" />
        <span className="truncate">{item.label}</span>
      </NavLink>
    );
  };

  return (
    <div className="min-h-screen relative">
      <AppBackground />
      {/* Mobile top bar */}
      <div className="fixed left-0 right-0 top-0 z-40 flex items-center gap-1 border-b border-slate-200 bg-white/95 px-2 shadow-[0_1px_0_rgb(15_23_42/0.04),0_8px_20px_-12px_rgb(15_23_42/0.18)] backdrop-blur-xl safe-top-bar dark:border-slate-800/70 dark:bg-slate-950/76 lg:hidden">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          aria-label="All tournaments"
        >
          <ChevronLeft size={20} />
        </button>
        <span className="min-w-0 flex-1 truncate px-1 text-sm font-bold text-slate-900 dark:text-slate-100">{tournament.name}</span>
        <div className="shrink-0">
          <NotificationBell />
        </div>
        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-primary-50 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:text-slate-400 dark:hover:bg-primary-900/25 dark:hover:text-primary-300"
          title="Profile"
          aria-label="Profile"
        >
          {appUser?.photoURL ? (
            <img src={appUser.photoURL} alt="" className="w-5 h-5 rounded-full object-cover border border-slate-200 dark:border-slate-700" referrerPolicy="no-referrer" />
          ) : (
            <UserCircle size={18} />
          )}
        </button>
        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none max-[359px]:hidden ${statusColors[displayStatus || tournament.status] || ''}`}>
          {formatTournamentStatus(displayStatus || tournament.status)}
        </span>
      </div>

      {/* Desktop sidebar */}
      <aside className="fixed left-0 top-0 z-50 hidden h-full w-72 flex-col border-r border-slate-200 bg-white/95 backdrop-blur-xl dark:border-slate-800/70 dark:bg-slate-950/76 lg:flex">
        <div className="shrink-0 border-b border-slate-200/70 p-4 dark:border-slate-800/70">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-semibold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <ChevronLeft size={16} /> All Tournaments
          </button>
          <div className="mt-3 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="overflow-hidden break-words text-base font-extrabold leading-tight tracking-[-0.02em] text-slate-950 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2] dark:text-slate-50">
                {tournament.name}
              </h1>
            </div>
            <div className="shrink-0">
              <NotificationBell />
            </div>
          </div>
        </div>

        <nav className="shrink-0 border-b border-slate-200/70 p-3 dark:border-slate-800/70">
          <div className="grid grid-cols-2 gap-2">
            {primaryNavItems.map(item => renderNavItem(item, true))}
          </div>
        </nav>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Tournament Progress Stepper */}
          <div className="border-b border-slate-200/70 dark:border-slate-800/70">
            <div className="px-4 pt-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
              Progress
            </div>
            <TournamentStepper
              status={displayStatus || tournament.status}
              tournamentId={tournament.id}
              parentTournamentId={tournament.parentTournamentId}
              categoryId={tournament.categoryId}
              canEditSettings={canEditSettings}
              lockedSteps={lockedStepReasons}
            />
          </div>

          {/* Category Switcher for Tourny Style tournaments */}
          <CategorySwitcher variant="sidebar" />

          <nav className="space-y-4 p-3">
            <div className="space-y-1">
              <div className={NAV_SECTION_LABEL}>Tournament</div>
              {tournamentNavItems.map(item => renderNavItem(item))}
            </div>

            <div className="space-y-1">
              <div className={NAV_SECTION_LABEL}>Tools</div>
              {toolsNavItems.map(item => renderNavItem(item))}
              {/* Scoreboard link (opens in new context) */}
              <a
                href={publicLinks?.follow ?? `#/tournament/${id}/follow`}
                target="_blank"
                rel="noopener noreferrer"
                className={`${NAV_ITEM_BASE} ${NAV_ITEM_INACTIVE}`}
              >
                <Monitor size={18} className="shrink-0" />
                <span className="truncate">Participant View</span>
              </a>
            </div>

            {/* Account section */}
            {isConfigured && (appUser || user) && (
              <div className="space-y-1 border-t border-slate-200/70 pt-3 dark:border-slate-800/70">
                <div className={NAV_SECTION_LABEL}>Account</div>
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  className={`${NAV_ITEM_BASE} ${NAV_ITEM_INACTIVE} w-full justify-start text-left`}
                >
                  {appUser?.photoURL || user?.photoURL ? (
                    <img src={appUser?.photoURL || user?.photoURL || ''} alt="" className="h-[18px] w-[18px] shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
                  ) : (
                    <UserCircle size={18} className="shrink-0" />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{appUser?.displayName || user?.displayName || 'Profile'}</span>
                    {roleInfo?.label && <span className="block truncate text-[10px] font-medium text-slate-400 dark:text-slate-500">{roleInfo.label}</span>}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className={`${NAV_ITEM_BASE} ${NAV_ITEM_INACTIVE} w-full justify-start text-left`}
                >
                  <LogOut size={18} className="shrink-0" />
                  <span className="truncate">Sign out</span>
                </button>
              </div>
            )}
          </nav>
        </div>

        {/* Compact footer: sync + version */}
        <div className="shrink-0 border-t border-slate-200/70 p-3 dark:border-slate-800/70">
          <div className="flex h-9 items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 shadow-sm shadow-slate-950/5 ring-1 ring-slate-200 dark:bg-slate-900/60 dark:ring-slate-800/80">
            <span className="inline-flex min-w-0 items-center gap-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <SyncStatusIndicator status={syncStatus} compact />
              <span className="truncate">{syncStatusLabel}</span>
            </span>
            <span className="shrink-0 text-[10px] font-semibold text-slate-400 dark:text-slate-500">v{APP_VERSION}</span>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="min-h-screen safe-main-offset lg:ml-72 lg:pb-0 lg:pt-0">
        {/* Mobile Category Switcher (hidden on desktop since it's in sidebar) */}
        <div className="lg:hidden">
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
