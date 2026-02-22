import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { CardSkeleton } from './components/common/Skeleton';

// Lazy-loaded pages for code splitting
const ProfilePage = lazy(() => import('./pages/ProfilePage').then(m => ({ default: m.ProfilePage })));
const UserManagementPage = lazy(() => import('./pages/UserManagementPage').then(m => ({ default: m.UserManagementPage })));
const Layout = lazy(() => import('./components/Layout').then(m => ({ default: m.Layout })));
const TournamentSetupPage = lazy(() => import('./pages/TournamentSetupPage').then(m => ({ default: m.TournamentSetupPage })));
const PairRegistrationPage = lazy(() => import('./pages/PairRegistrationPage').then(m => ({ default: m.PairRegistrationPage })));
const GroupStagePage = lazy(() => import('./pages/GroupStagePage').then(m => ({ default: m.GroupStagePage })));
const KnockoutPage = lazy(() => import('./pages/KnockoutPage').then(m => ({ default: m.KnockoutPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const CourtsPage = lazy(() => import('./pages/CourtsPage').then(m => ({ default: m.CourtsPage })));
const StatsPage = lazy(() => import('./pages/StatsPage').then(m => ({ default: m.StatsPage })));
const ScoreboardPage = lazy(() => import('./pages/ScoreboardPage').then(m => ({ default: m.ScoreboardPage })));
const PrintBracketPage = lazy(() => import('./pages/PrintBracketPage').then(m => ({ default: m.PrintBracketPage })));
const ScoreHistoryPage = lazy(() => import('./pages/ScoreHistoryPage').then(m => ({ default: m.ScoreHistoryPage })));
const SharePage = lazy(() => import('./pages/SharePage').then(m => ({ default: m.SharePage })));
const ArchivesPage = lazy(() => import('./pages/ArchivesPage').then(m => ({ default: m.ArchivesPage })));
const LeaderboardPage = lazy(() => import('./pages/LeaderboardPage').then(m => ({ default: m.LeaderboardPage })));
const AnnouncementsPage = lazy(() => import('./pages/AnnouncementsPage').then(m => ({ default: m.AnnouncementsPage })));

function PageLoadingFallback() {
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex items-center justify-center">
      <div className="w-full max-w-lg p-6 space-y-4">
        <CardSkeleton />
        <CardSkeleton />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<PageLoadingFallback />}>
      <Routes>
        {/* Public routes */}
        <Route path="/login" element={<LoginPage />} />
        {/* Standalone pages — no sidebar, no auth required (spectator views) */}
        <Route path="/tournament/:id/scoreboard" element={<ScoreboardPage />} />
        <Route path="/tournament/:id/print" element={<PrintBracketPage />} />

        {/* Protected routes — require authentication */}
        <Route path="/" element={<ProtectedRoute><HomePage /></ProtectedRoute>} />
        <Route path="/users" element={<ProtectedRoute><UserManagementPage /></ProtectedRoute>} />
        <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
        <Route path="/archives" element={<ProtectedRoute><ArchivesPage /></ProtectedRoute>} />
        <Route path="/leaderboard" element={<ProtectedRoute><LeaderboardPage /></ProtectedRoute>} />
        <Route path="/tournament/:id" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="setup" element={<TournamentSetupPage />} />
          <Route path="registration" element={<PairRegistrationPage />} />
          <Route path="groups" element={<GroupStagePage />} />
          <Route path="knockout" element={<KnockoutPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="courts" element={<CourtsPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="history" element={<ScoreHistoryPage />} />
          <Route path="share" element={<SharePage />} />
          <Route path="announcements" element={<AnnouncementsPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
