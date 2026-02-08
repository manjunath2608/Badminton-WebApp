import { Outlet, NavLink, useParams, useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { LayoutDashboard, Users, Grid3X3, Trophy, Timer, BarChart3, Settings, ChevronLeft, Menu, X } from 'lucide-react';
import { useState } from 'react';
import { formatTournamentStatus } from '../utils/formatters';
import { TournamentStepper } from './TournamentStepper';
import { ToastContainer } from './common/Toast';

const navItems = [
  { to: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: 'registration', label: 'Teams', icon: Users },
  { to: 'groups', label: 'Groups', icon: Grid3X3 },
  { to: 'knockout', label: 'Knockout', icon: Trophy },
  { to: 'courts', label: 'Courts', icon: Timer },
  { to: 'stats', label: 'Stats', icon: BarChart3 },
  { to: 'setup', label: 'Settings', icon: Settings },
];

export function Layout() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => (id ? s.tournaments[id] : undefined));
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!tournament) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-800 mb-2">Tournament not found</h2>
          <button onClick={() => navigate('/')} className="text-primary-600 hover:text-primary-700 font-medium">Go back to home</button>
        </div>
      </div>
    );
  }

  const statusColors: Record<string, string> = {
    setup: 'bg-slate-100 text-slate-700', registration: 'bg-blue-100 text-blue-700',
    group_stage: 'bg-amber-100 text-amber-700', knockout: 'bg-purple-100 text-purple-700',
    completed: 'bg-green-100 text-green-700',
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-white border-b border-slate-200 z-40 flex items-center px-4">
        <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 -ml-2 text-slate-600">
          {sidebarOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
        <span className="ml-3 font-semibold text-slate-800 truncate">{tournament.name}</span>
      </div>
      {sidebarOpen && <div className="lg:hidden fixed inset-0 bg-black/30 z-40" onClick={() => setSidebarOpen(false)} />}
      <aside className={`fixed top-0 left-0 h-full w-64 bg-white border-r border-slate-200/80 z-50 transition-transform duration-300 ease-out lg:translate-x-0 shadow-xl lg:shadow-none ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="h-full flex flex-col">
          <div className="p-5 border-b border-slate-100">
            <button onClick={() => navigate('/')} className="flex items-center gap-2 text-slate-500 hover:text-slate-700 text-sm mb-3">
              <ChevronLeft size={16} /> All Tournaments
            </button>
            <h1 className="font-bold text-slate-900 truncate">{tournament.name}</h1>
            <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium mt-1 ${statusColors[tournament.status] || ''}`}>
              {formatTournamentStatus(tournament.status)}
            </span>
          </div>

          {/* Tournament Progress Stepper */}
          <div className="border-b border-slate-100">
            <TournamentStepper status={tournament.status} />
          </div>

          <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
            {navItems.map((item) => (
              <NavLink key={item.to} to={`/tournament/${id}/${item.to}`} onClick={() => setSidebarOpen(false)}
                className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${isActive ? 'bg-primary-50 text-primary-700 shadow-sm shadow-primary-100/50' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'}`}>
                <item.icon size={18} />{item.label}
              </NavLink>
            ))}
          </nav>
          <div className="p-4 border-t border-slate-100 text-xs text-slate-400">Badminton Tournament Manager</div>
        </div>
      </aside>
      <main className="lg:ml-64 pt-16 lg:pt-0 min-h-screen">
        <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto animate-fadeIn"><Outlet /></div>
      </main>
      <ToastContainer />
    </div>
  );
}
