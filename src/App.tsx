import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { UserManagementPage } from './pages/UserManagementPage';
import { TournamentSetupPage } from './pages/TournamentSetupPage';
import { PairRegistrationPage } from './pages/PairRegistrationPage';
import { GroupStagePage } from './pages/GroupStagePage';
import { KnockoutPage } from './pages/KnockoutPage';
import { DashboardPage } from './pages/DashboardPage';
import { CourtsPage } from './pages/CourtsPage';
import { StatsPage } from './pages/StatsPage';
import { ScoreboardPage } from './pages/ScoreboardPage';
import { PrintBracketPage } from './pages/PrintBracketPage';
import { ScoreHistoryPage } from './pages/ScoreHistoryPage';
import { SharePage } from './pages/SharePage';
import { ArchivesPage } from './pages/ArchivesPage';

export default function App() {
  return (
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
        <Route path="profile" element={<ProfilePage />} />
        <Route path="users" element={<UserManagementPage />} />
      </Route>
    </Routes>
  );
}
