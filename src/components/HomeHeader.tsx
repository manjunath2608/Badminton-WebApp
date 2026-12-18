import { useNavigate } from 'react-router-dom';
import { WorkspaceNav } from './WorkspaceNav';
import { Archive } from 'lucide-react';
import { NotificationBell } from './NotificationBell';
import { AccountMenu, AvatarImage, HEADER_ICON_BUTTON } from './AccountMenu';
import { IconButton } from './common/IconButton';
import { usePermissions } from '../hooks/usePermissions';
// Single logo copy lives in public/ (also used by the manifest and
// notifications); importing a second copy from src/assets shipped it twice.
const shuttleSmashersLogo = import.meta.env.BASE_URL + 'shuttle-smashers-logo.jpg';

/**
 * Signed-in app bar for the tournament list: one 56px row (plus the iOS safe area), solid background,
 * brand on the left and equal 44px icon buttons on the right.
 */
export function HomeHeader({ onSignOut, maxWidthClass }: { onSignOut: () => void | Promise<void>; maxWidthClass: string }) {
  const navigate = useNavigate();
  const { canManageUsers } = usePermissions();

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white safe-area-pt">
      <div className={`${maxWidthClass} event-appbar mx-auto items-center gap-2 px-4 sm:px-6 lg:px-8`}>
        <button
          type="button"
          onClick={() => navigate('/tournaments')}
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          aria-label="All tournaments"
        >
          <img src={shuttleSmashersLogo} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-slate-200" />
          <span className="hidden min-w-0 truncate text-sm font-extrabold tracking-[-0.01em] text-slate-950 min-[390px]:inline">Tournaments</span>
        </button>
        <WorkspaceNav />
        <div className="event-appbar-actions flex shrink-0 items-center gap-2">
          <NotificationBell variant="outline" />
          {canManageUsers && (
            <IconButton aria-label="Tournament history" title="Tournament history" onClick={() => navigate('/archives')} className={`${HEADER_ICON_BUTTON} event-account-shortcut`}>
              <Archive size={19} aria-hidden="true" />
            </IconButton>
          )}
          <IconButton aria-label="Profile" title="Profile" onClick={() => navigate('/profile')} className={`${HEADER_ICON_BUTTON} event-account-shortcut`}>
            <AvatarImage size={28} />
          </IconButton>
          <AccountMenu onSignOut={onSignOut} />
        </div>
      </div>
    </header>
  );
}
