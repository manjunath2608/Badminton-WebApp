import { Navigate, Outlet, NavLink, useLocation, useParams, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useTournamentStore } from '../stores/tournamentStore';
import { ChevronLeft, ExternalLink, LogOut, Monitor, UserCircle } from 'lucide-react';
import { formatTournamentStatus } from '../utils/formatters';
import { TournamentStepper } from './TournamentStepper';
import { ToastContainer } from './common/Toast';
import { Badge } from './common/Badge';
import { BottomNav } from './BottomNav';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import { NotificationBell } from './NotificationBell';
import { HEADER_ICON_BUTTON, AvatarImage } from './AccountMenu';
import { IconButton } from './common/IconButton';
import { useSyncStatus } from './FirebaseSyncProvider';
import { useAuth } from './AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { APP_VERSION } from '../version';
import { ROLE_PERMISSIONS } from '../types/auth';
import { useMatchNotifications } from '../hooks/useMatchNotifications';
import { useAutoAcceptRegistrations } from '../hooks/useAutoAcceptRegistrations';
import { useKnockoutCourtDispatch } from '../hooks/useKnockoutCourtDispatch';
import { useBracketSelfHeal } from '../hooks/useBracketSelfHeal';
import { CategorySwitcher } from './CategorySwitcher';
import { useShareLinks } from '../hooks/useShareLinks';
import { AppBackground } from './AppBackground';
import { shouldSyncDerivedTournamentStatus } from '../utils/tournamentProgress';
import { getSyncStatusLabel } from '../utils/syncStatus';
import { CATEGORY_ONLY_PAGES, CATEGORY_OVERVIEW_LOCK_REASON, useTournamentNavContext } from '../navigation/phase';
import { NAV, currentPathOf, currentStageKey, getSidebarSections, type NavCaps, type RouteKey } from '../navigation/routes';
import type { TournamentStatus } from '../types';

const NAV_ITEM_BASE = 'group relative flex min-h-9 w-full items-center gap-3 rounded-lg px-3 py-1.5 text-left text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white';
const NAV_ITEM_ACTIVE = 'bg-primary-50 text-primary-800 ring-1 ring-primary-200/80 before:absolute before:left-0 before:top-2 before:bottom-2 before:w-[3px] before:rounded-full before:bg-primary-600';
const NAV_ITEM_INACTIVE = 'text-slate-600 ring-1 ring-transparent hover:bg-slate-100 hover:text-slate-950';
const NAV_ITEM_DISABLED = 'cursor-not-allowed text-slate-400 ring-1 ring-transparent';
const NAV_SECTION_LABEL = 'type-eyebrow px-3 pb-1';

const STATUS_BADGE: Record<TournamentStatus, string> = {
  setup: 'default',
  registration: 'info',
  group_stage: 'warning',
  knockout: 'purple',
  completed: 'success',
};

export function Layout() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { tournament, displayStatus, knockoutGate, isCategoryOverview, lockReason } = useTournamentNavContext(id);
  const syncStatus = useSyncStatus();
  const syncStatusLabel = getSyncStatusLabel(syncStatus);
  const { user, appUser, signOut, isConfigured } = useAuth();
  const { canEditSettings, canShareTournament, canManageTeams, canPostAnnouncements, canEditScores } = usePermissions();

  const { links: publicLinks } = useShareLinks(id);

  // Auto-trigger match notifications for admin/editor users
  useMatchNotifications(id || '');
  useAutoAcceptRegistrations(id);
  useKnockoutCourtDispatch(id);
  useBracketSelfHeal(id);

  useEffect(() => {
    if (!tournament || !displayStatus) return;
    if (shouldSyncDerivedTournamentStatus(tournament, displayStatus)) {
      setTournamentStatus(tournament.id, displayStatus);
    }
  }, [displayStatus, setTournamentStatus, tournament]);

  if (!tournament) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-800 mb-2">Tournament not found</h2>
          <button onClick={() => navigate('/tournaments')} className="text-primary-600 hover:text-primary-700 font-medium">Go back to home</button>
        </div>
      </div>
    );
  }

  // A per-category page opened on the Overview (bookmark, back button) would be empty: show Today instead.
  if (id && isCategoryOverview && CATEGORY_ONLY_PAGES.has(currentPathOf(location.pathname, id).slice(1))) {
    return <Navigate to={`/tournament/${id}/dashboard`} replace />;
  }

  const shownStatus: TournamentStatus = displayStatus || tournament.status;
  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const roleInfo = appUser ? ROLE_PERMISSIONS[appUser.role] : null;
  const caps: NavCaps = { canEditSettings, canShareTournament, canManageTeams, canPostAnnouncements, canEditScores };
  const sections = getSidebarSections(caps);
  const nowKey = currentStageKey(shownStatus);
  const lockedStepReasons: Partial<Record<TournamentStatus, string>> = {
    ...(!knockoutGate.allowed ? { knockout: knockoutGate.reason || 'Finish group stage first' } : {}),
    ...(isCategoryOverview ? { group_stage: CATEGORY_OVERVIEW_LOCK_REASON, knockout: CATEGORY_OVERVIEW_LOCK_REASON } : {}),
    ...(shownStatus !== 'completed' ? { completed: 'Complete the tournament first' } : {}),
  };

  const renderNavItem = (key: RouteKey) => {
    const item = NAV[key];
    const Icon = item.icon;
    const label = item.sidebarLabel ?? item.moreLabel;
    const reason = lockReason(key);

    if (reason) {
      return (
        <button
          key={key}
          type="button"
          disabled
          aria-disabled="true"
          title={reason}
          className={`${NAV_ITEM_BASE} ${NAV_ITEM_DISABLED}`}
        >
          <Icon size={18} className="shrink-0" />
          <span className="truncate">{label}</span>
        </button>
      );
    }

    return (
      <NavLink
        key={key}
        to={`/tournament/${key === 'setup' ? tournament.parentTournamentId || id : id}${item.path}`}
        className={({ isActive }) => `${NAV_ITEM_BASE} ${isActive ? NAV_ITEM_ACTIVE : NAV_ITEM_INACTIVE}`}
      >
        <Icon size={18} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {nowKey === key && (
          <span aria-hidden="true" title="Current stage" className="h-2 w-2 shrink-0 rounded-full bg-primary-500 ring-2 ring-primary-100" />
        )}
      </NavLink>
    );
  };

  return (
    <div className="min-h-screen relative">
      <AppBackground />
      {/* Mobile top bar: one solid 56px row (+ safe area): back, title/status, bell, profile */}
      <div className="fixed left-0 right-0 top-0 z-40 flex items-center gap-2 border-b border-slate-200 bg-white px-2 safe-top-bar lg:hidden">
        <IconButton
          onClick={() => navigate('/tournaments')}
          aria-label="All tournaments"
          className="text-slate-500 hover:text-slate-800"
        >
          <ChevronLeft size={22} aria-hidden="true" />
        </IconButton>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-bold text-slate-900">{tournament.name}</p>
          <Badge variant={STATUS_BADGE[shownStatus]} className="mt-0.5 !px-2 !py-0.5">
            {formatTournamentStatus(shownStatus)}
          </Badge>
        </div>
        <NotificationBell variant="outline" />
        <IconButton
          onClick={() => navigate('/profile')}
          title="Profile"
          aria-label="Profile"
          className={HEADER_ICON_BUTTON}
        >
          <AvatarImage size={28} />
        </IconButton>
      </div>

      {/* Desktop sidebar */}
      <aside className="fixed left-0 top-0 z-50 hidden h-full w-72 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="shrink-0 border-b border-slate-200/70 p-4">
          <button
            type="button"
            onClick={() => navigate('/tournaments')}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2.5 text-sm font-semibold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400"
          >
            <ChevronLeft size={16} /> All tournaments
          </button>
          <div className="mt-3 flex items-start gap-3">
            <div className="min-w-0 flex-1">
              <h1 className="overflow-hidden break-words text-base font-extrabold leading-tight tracking-[-0.02em] text-slate-950 [display:-webkit-box] [-webkit-box-orient:vertical] [-webkit-line-clamp:2]">
                {tournament.name}
              </h1>
              <div className="mt-2">
                <Badge variant={STATUS_BADGE[shownStatus]}>{formatTournamentStatus(shownStatus)}</Badge>
              </div>
            </div>
            <div className="shrink-0">
              <NotificationBell />
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* Compact stage stepper */}
          <div className="border-b border-slate-200/70">
            <TournamentStepper
              status={shownStatus}
              tournamentId={tournament.id}
              parentTournamentId={tournament.parentTournamentId}
              categoryId={tournament.categoryId}
              canEditSettings={canEditSettings}
              lockedSteps={lockedStepReasons}
            />
          </div>

          {/* Category Switcher for Tourny Style tournaments */}
          <CategorySwitcher variant="sidebar" />

          <nav aria-label="Tournament" className="space-y-2 p-3">
            {sections.map((section, index) => (
              <div key={section.title ?? `section-${index}`} className="space-y-0.5">
                {section.title && <div className={NAV_SECTION_LABEL}>{section.title}</div>}
                {section.items.map((key) => renderNavItem(key))}
                {section.title === 'Communicate' && (
                  <a
                    href={publicLinks?.follow ?? `#/tournament/${id}/follow`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${NAV_ITEM_BASE} ${NAV_ITEM_INACTIVE}`}
                  >
                    <Monitor size={18} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">Spectator view</span>
                    <ExternalLink size={14} className="shrink-0 text-slate-400" aria-hidden="true" />
                  </a>
                )}
              </div>
            ))}
          </nav>
        </div>

        {/* Footer: account (when sign-in is configured), sync status, version */}
        <div className="shrink-0 space-y-2 border-t border-slate-200/70 p-3">
          {isConfigured && (appUser || user) && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className={`${NAV_ITEM_BASE} ${NAV_ITEM_INACTIVE} min-w-0 flex-1`}
              >
                {appUser?.photoURL || user?.photoURL ? (
                  <img src={appUser?.photoURL || user?.photoURL || ''} alt="" className="h-[18px] w-[18px] shrink-0 rounded-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <UserCircle size={18} className="shrink-0" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{appUser?.displayName || user?.displayName || 'Profile'}</span>
                  {roleInfo?.label && <span className="block truncate text-[11px] font-medium text-slate-500">{roleInfo.label}</span>}
                </span>
              </button>
              <IconButton onClick={handleSignOut} aria-label="Sign out" title="Sign out">
                <LogOut size={18} aria-hidden="true" />
              </IconButton>
            </div>
          )}
          <div className="flex h-9 items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 shadow-sm shadow-slate-950/5 ring-1 ring-slate-200">
            <span className="inline-flex min-w-0 items-center gap-2 text-[11px] font-semibold text-slate-500">
              <SyncStatusIndicator status={syncStatus} compact />
              <span className="truncate">{syncStatusLabel}</span>
            </span>
            <span className="shrink-0 text-[11px] font-semibold text-slate-500">v{APP_VERSION}</span>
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
