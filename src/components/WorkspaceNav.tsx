import { useLayoutEffect } from 'react';
import { NavLink, useLocation, useNavigationType } from 'react-router-dom';
import { CalendarDays, Trophy } from 'lucide-react';
import { useAuth } from './AuthContext';

export function WorkspaceNav() {
  const { appUser, user } = useAuth();
  const owner = !!user && appUser?.role === 'owner';
  const { pathname } = useLocation();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (owner && navigation === 'PUSH') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname, navigation, owner]);
  if (!owner) return null;
  return <nav className="workspace-nav" aria-label="Club workspaces">
    <NavLink to="/tournaments"><Trophy size={16} aria-hidden="true" /><span>Tournaments</span></NavLink>
    <NavLink to="/weekly/manage" aria-label="Weekly badminton"><CalendarDays size={16} aria-hidden="true" /><span>Weekly<span className="workspace-sport"> badminton</span></span></NavLink>
  </nav>;
}
