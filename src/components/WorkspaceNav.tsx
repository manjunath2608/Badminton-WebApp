import { NavLink } from 'react-router-dom';
import { CalendarDays, Trophy } from 'lucide-react';
import { useAuth } from './AuthContext';

export function WorkspaceNav() {
  const { appUser, user } = useAuth();
  if (!user || appUser?.role !== 'owner') return null;
  return <nav className="workspace-nav" aria-label="Club workspaces">
    <NavLink to="/tournaments"><Trophy size={16} /> Tournaments</NavLink>
    <NavLink to="/weekly/manage" aria-label="Weekly badminton"><CalendarDays size={16} /><span>Weekly<span className="workspace-sport"> badminton</span></span></NavLink>
  </nav>;
}
