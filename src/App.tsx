import { isClubLanding } from './weekly/weeklyStart';
import { preloadWeekly } from './weekly/preloadWeekly';
import { canManageWeeklyGames } from './types/auth';
import { Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, useParams } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { useAuth } from './components/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { WorkspaceLoading } from './components/WorkspaceLoading';
import { InstallPrompt } from './components/InstallPrompt';
import { UpdatePrompt } from './components/UpdatePrompt';
import { lazyWithRetry, clearChunkReloadFlag } from './utils/lazyWithRetry';

// Lazy-loaded pages for code splitting. lazyWithRetry auto-recovers when
// chunk hashes go stale after a deploy (one-shot hard reload).
const importWeeklyPage = () => import('./pages/WeeklyPage').then(m => ({ default: m.WeeklyPage }));
let weeklyModule: ReturnType<typeof importWeeklyPage> | undefined;
function loadWeeklyPage() {
  return weeklyModule ??= importWeeklyPage().catch(error => {
    weeklyModule = undefined;
    throw error;
  });
}
// On a weekly deep link the browser can fetch the view while Firebase restores
// the signed-in account. The protected route still decides who can enter it.
if (isClubLanding(window.location.hash) || /^#\/weekly(?:\/manage)?(?:[/?]|$)/.test(window.location.hash)) {
  preloadWeekly();
  void loadWeeklyPage().catch(() => { /* The route retries failed imports. */ });
}
const WeeklyPage = lazyWithRetry(loadWeeklyPage);
// Resolve the route and the account in parallel. Mounting a second lazy
// boundary after authorization delayed an already-downloaded page by ~300ms.
const WeeklyManagement = lazyWithRetry(async () => {
  const { default: Page } = await loadWeeklyPage();
  return {
    default: function WeeklyManagementRoute() {
      return <ProtectedRoute><ClubLanding Page={Page} /></ProtectedRoute>;
    },
  };
});
const HomePage = lazyWithRetry(() => import('./pages/HomePage').then(m => ({ default: m.HomePage })));
const ProfilePage = lazyWithRetry(() => import('./pages/ProfilePage').then(m => ({ default: m.ProfilePage })));
const UserManagementPage = lazyWithRetry(() => import('./pages/UserManagementPage').then(m => ({ default: m.UserManagementPage })));
const Layout = lazyWithRetry(() => import('./components/Layout').then(m => ({ default: m.Layout })));
const TournamentSetupPage = lazyWithRetry(() => import('./pages/TournamentSetupPage').then(m => ({ default: m.TournamentSetupPage })));
const PairRegistrationPage = lazyWithRetry(() => import('./pages/PairRegistrationPage').then(m => ({ default: m.PairRegistrationPage })));
const PublicRegistrationPage = lazyWithRetry(() => import('./pages/PublicRegistrationPage').then(m => ({ default: m.PublicRegistrationPage })));
const GroupStagePage = lazyWithRetry(() => import('./pages/GroupStagePage').then(m => ({ default: m.GroupStagePage })));
const KnockoutPage = lazyWithRetry(() => import('./pages/KnockoutPage').then(m => ({ default: m.KnockoutPage })));
const DashboardPage = lazyWithRetry(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const CourtsPage = lazyWithRetry(() => import('./pages/CourtsPage').then(m => ({ default: m.CourtsPage })));
const LiveOperationsPage = lazyWithRetry(() => import('./pages/LiveOperationsPage').then(m => ({ default: m.LiveOperationsPage })));
const StatsPage = lazyWithRetry(() => import('./pages/StatsPage').then(m => ({ default: m.StatsPage })));
const ScoreboardPage = lazyWithRetry(() => import('./pages/ScoreboardPage').then(m => ({ default: m.ScoreboardPage })));
const PrintBracketPage = lazyWithRetry(() => import('./pages/PrintBracketPage').then(m => ({ default: m.PrintBracketPage })));
const ScoreHistoryPage = lazyWithRetry(() => import('./pages/ScoreHistoryPage').then(m => ({ default: m.ScoreHistoryPage })));
const SharePage = lazyWithRetry(() => import('./pages/SharePage').then(m => ({ default: m.SharePage })));
const ArchivesPage = lazyWithRetry(() => import('./pages/ArchivesPage').then(m => ({ default: m.ArchivesPage })));
const AnnouncementsPage = lazyWithRetry(() => import('./pages/AnnouncementsPage').then(m => ({ default: m.AnnouncementsPage })));

/** An unknown page under a tournament (old bookmark, typo) lands on Today instead of a blank screen. */
function TournamentHomeRedirect() {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={id ? `/tournament/${id}/dashboard` : '/'} replace />;
}

/**
 * Front door: signed-out visitors land on the public schedule (owner
 * sign-in stays in its header), signed-in users keep the club landing.
 */
function RootLanding() {
  const { user, loading, isConfigured } = useAuth();
  if (isConfigured && loading) return <WorkspaceLoading />;
  if (!user) return <WeeklyPage />;
  return <ClubLanding />;
}

function ClubLanding({ Page }: { Page?: typeof import('./pages/WeeklyPage').WeeklyPage }) {
  const { appUser, user } = useAuth();
  if (user && (!appUser || appUser.uid !== user.uid)) {
    return <WorkspaceLoading />;
  }
  if (!user || !canManageWeeklyGames(appUser?.role)) return <Navigate to="/tournaments" replace />;
  return Page ? <Page key={user.uid} workspace /> : <Navigate to="/weekly/manage" replace />;
}

export default function App() {
  // Once we've successfully rendered, clear the reload flag so a future
  // deploy in this same browser session can recover again.
  useEffect(() => { clearChunkReloadFlag(); }, []);

  return (
    <Suspense fallback={<WorkspaceLoading />}>
      <InstallPrompt />
      <UpdatePrompt />
      <Routes>
        {/* Public routes */}
        <Route path="/weekly" element={<WeeklyPage />} />
        <Route path="/weekly/manage" element={<WeeklyManagement />} />
        <Route path="/login" element={<LoginPage />} />
        {/* Standalone pages — no sidebar, no auth required (spectator views) */}
        <Route path="/tournament/:id/follow" element={<ScoreboardPage />} />
        <Route path="/tournament/:id/scoreboard" element={<ScoreboardPage />} />
        <Route path="/tournament/:id/print" element={<PrintBracketPage />} />
        <Route path="/tournament/:id/join" element={<PublicRegistrationPage />} />

        {/* Protected routes — require authentication */}
        <Route path="/" element={<RootLanding />} />
        <Route path="/tournaments" element={<ProtectedRoute><HomePage /></ProtectedRoute>} />
        <Route path="/users" element={<ProtectedRoute><UserManagementPage /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="/archives" element={<ProtectedRoute><ArchivesPage /></ProtectedRoute>} />
        <Route path="/leaderboard" element={<ProtectedRoute><Navigate to="/" replace /></ProtectedRoute>} />
        <Route path="/tournament/:id" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="setup" element={<TournamentSetupPage />} />
          <Route path="registration" element={<PairRegistrationPage />} />
          <Route path="operations" element={<LiveOperationsPage />} />
          <Route path="groups" element={<GroupStagePage />} />
          <Route path="knockout" element={<KnockoutPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="courts" element={<CourtsPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="history" element={<ScoreHistoryPage />} />
          <Route path="share" element={<SharePage />} />
          <Route path="announcements" element={<AnnouncementsPage />} />
          <Route path="*" element={<TournamentHomeRedirect />} />
        </Route>

        {/* Anything else goes home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
