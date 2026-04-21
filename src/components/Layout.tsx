import { Outlet, NavLink, useParams, useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { LayoutDashboard, Users, Grid3X3, Trophy, Timer, BarChart3, Settings, ChevronLeft, Share2, History, Monitor, LogOut, Megaphone, UserCircle } from 'lucide-react';
import { formatTournamentStatus } from '../utils/formatters';
import { TournamentStepper } from './TournamentStepper';
import { ToastContainer } from './common/Toast';
import { ThemeToggle } from './common/ThemeToggle';
import { BottomNav } from './BottomNav';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import { NotificationBell } from './NotificationBell';
import { useSyncStatus } from './FirebaseSyncProvider';
import { useAuth } from './AuthProvider';
import { usePermissions } from '../hooks/usePermissions';
import { APP_VERSION } from '../version';
import shuttleSmashersLogo from '../assets/shuttle-smashers-logo.jpg';
import { ROLE_PERMISSIONS } from '../types/auth';
import { useMatchNotifications } from '../hooks/useMatchNotifications';
import { CategorySwitcher } from './CategorySwitcher';

const navItems: { to: string; label: string; icon: any; adminOnly?: boolean }[] = [
  { to: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: 'registration', label: 'Teams', icon: Users },
  { to: 'groups', label: 'Groups', icon: Grid3X3 },
  { to: 'knockout', label: 'Knockout', icon: Trophy },
  { to: 'courts', label: 'Courts', icon: Timer },
  { to: 'stats', label: 'Stats', icon: BarChart3 },
  { to: 'announcements', label: 'Announcements', icon: Megaphone },
  { to: 'share', label: 'Share', icon: Share2 },
  { to: 'history', label: 'History', icon: History },
  { to: 'setup', label: 'Settings', icon: Settings, adminOnly: true },
];

export function Layout() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => (id ? s.tournaments[id] : undefined));
  const syncStatus = useSyncStatus();
  const { user, appUser, signOut, isConfigured } = useAuth();
  const { canEditSettings } = usePermissions();

  // Auto-trigger match notifications for admin/editor users
  useMatchNotifications(id || '');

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

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900">
      {/* Mobile top bar */}
      <div className="lg:hidden fixed top-0 left-0 right-0 safe-top-bar bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-700 z-40 flex items-end px-4 pb-2">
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
        <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ml-1 ${statusColors[tournament.status] || ''}`}>
          {formatTournamentStatus(tournament.status)}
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
          <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium mt-1 ${statusColors[tournament.status] || ''}`}>
            {formatTournamentStatus(tournament.status)}
          </span>
        </div>

        {/* Tournament Progress Stepper */}
        <div className="border-b border-slate-100 dark:border-slate-700">
          <TournamentStepper status={tournament.status} />
        </div>

        {/* Category Switcher for Tourny Style tournaments */}
        <CategorySwitcher />

        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {navItems.filter(item => !item.adminOnly || canEditSettings).map((item) => (
            <NavLink key={item.to} to={`/tournament/${id}/${item.to}`}
              className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${isActive ? 'bg-primary-50 text-primary-700 shadow-sm shadow-primary-100/50 dark:bg-primary-900/30 dark:text-primary-400' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'}`}>
              <item.icon size={18} />{item.label}
            </NavLink>
          ))}
          {/* Scoreboard link (opens in new context) */}
          <a
            href={`#/tournament/${id}/scoreboard`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-all duration-150"
          >
            <Monitor size={18} /> Spectator View
          </a>

        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-700 space-y-3">
          {/* User info */}
          {isConfigured && (appUser || user) && (
            <div className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800">
              <button onClick={() => navigate('/profile')} className="flex items-center gap-2 flex-1 min-w-0 hover:opacity-80 transition-opacity" title="View Profile">
                {appUser?.photoURL || user?.photoURL ? (
                  <img src={appUser?.photoURL || user?.photoURL || ''} alt="" className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" referrerPolicy="no-referrer" />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-primary-100 dark:bg-primary-900/40 flex items-center justify-center text-xs font-bold text-primary-600 dark:text-primary-400 shrink-0">
                    {(appUser?.displayName || user?.displayName || appUser?.email || user?.email || '?')[0].toUpperCase()}
                  </div>
                )}
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">{appUser?.displayName || user?.displayName || 'User'}</p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500">{roleInfo?.emoji} {roleInfo?.label}</p>
                </div>
              </button>
              <button onClick={handleSignOut} className="p-1 text-slate-400 hover:text-red-500 dark:text-slate-500 dark:hover:text-red-400 rounded-lg transition-colors" title="Sign out">
                <LogOut size={14} />
              </button>
            </div>
          )}

          <ThemeToggle />
          <SyncStatusIndicator status={syncStatus} />
          <div className="flex items-center gap-2">
            <img src={shuttleSmashersLogo} alt="Shuttle Smashers logo" className="w-6 h-6 rounded-full object-cover border border-slate-200 dark:border-slate-700" />
            <div className="text-xs text-slate-400 dark:text-slate-500">🏸 Shuttle Smashers v{APP_VERSION}</div>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <main className="lg:ml-64 lg:pt-0 lg:pb-0 min-h-screen safe-main-offset">
        {/* Mobile Category Switcher (hidden on desktop since it's in sidebar) */}
        <div className="lg:hidden border-b border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900">
          <CategorySwitcher />
        </div>
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto animate-fadeIn"><Outlet /></div>
      </main>

      {/* Mobile bottom navigation */}
      <BottomNav />

      <ToastContainer />
    </div>
  );
}
