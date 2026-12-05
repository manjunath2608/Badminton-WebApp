import { ShuttlecockIcon } from '../assets/ShuttlecockIcon';
import { canManageWeeklyGames } from '../types/auth';
import { useLayoutEffect } from 'react';
import { NavLink, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { CalendarDays, Trophy } from 'lucide-react';
import { useIsAtLeast } from './layout/breakpoints';
import { useAuth } from './AuthContext';

export function WorkspaceNav() {
  const { appUser, user } = useAuth();
  const canSwitch = !!user && canManageWeeklyGames(appUser?.role);
  const { pathname } = useLocation();
  const desktop = useIsAtLeast(761);
  const navigate = useNavigate();
  const navigation = useNavigationType();
  useLayoutEffect(() => {
    if (canSwitch && navigation === 'PUSH') {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname, navigation, canSwitch]);
  if (!canSwitch) return null;
  return (
    <nav className="workspace-nav" aria-label="Club workspaces">
      {[
        { to: '/tournaments', label: 'Tournaments', icon: Trophy },
        { to: '/weekly/manage', label: 'Weekly badminton', icon: CalendarDays },
      ].map(({ to, label, icon: Icon }) => {
        const weeklyTitle = !desktop && pathname === '/weekly/manage' && to === pathname;
        const content = <>{weeklyTitle
          ? <span className="wk-nav-shuttle" aria-hidden="true"><ShuttlecockIcon size={20} /></span>
          : <Icon size={16} aria-hidden="true" />}<span>{label}</span></>;
        if (desktop) return <NavLink key={to} to={to}>{content}</NavLink>;
        return (
          <button key={to} type="button" aria-current={pathname === to ? 'page' : undefined}
            onClick={() => { if (pathname !== to) navigate(to); }}>
            {content}
          </button>
        );
      })}
    </nav>
  );
}
