import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { TournamentSetupPage } from './pages/TournamentSetupPage';
import { PairRegistrationPage } from './pages/PairRegistrationPage';
import { GroupStagePage } from './pages/GroupStagePage';
import { KnockoutPage } from './pages/KnockoutPage';
import { DashboardPage } from './pages/DashboardPage';
import { CourtsPage } from './pages/CourtsPage';
import { StatsPage } from './pages/StatsPage';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/tournament/:id" element={<Layout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="setup" element={<TournamentSetupPage />} />
        <Route path="registration" element={<PairRegistrationPage />} />
        <Route path="groups" element={<GroupStagePage />} />
        <Route path="knockout" element={<KnockoutPage />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="courts" element={<CourtsPage />} />
        <Route path="stats" element={<StatsPage />} />
      </Route>
    </Routes>
  );
}
