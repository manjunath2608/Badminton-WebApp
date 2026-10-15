import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Archive, ChevronRight, LogOut, MoreHorizontal, ShieldCheck, UserCircle } from 'lucide-react';
import { Modal } from './common/Modal';
import { IconButton } from './common/IconButton';
import { useAuth } from './AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { ROLE_PERMISSIONS } from '../types/auth';

export const HEADER_ICON_BUTTON = 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100';

const ROW = 'flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500';

function MenuRow({ icon, label, onClick, tone = 'default', showChevron = true }: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  tone?: 'default' | 'danger';
  showChevron?: boolean;
}) {
  const danger = tone === 'danger';
  return (
    <button
      type="button"
     
      onClick={onClick}
      className={`${ROW} ${danger ? 'text-danger-700 hover:bg-danger-50 active:bg-danger-100' : 'text-slate-800 hover:bg-slate-50 active:bg-slate-100'}`}
    >
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${danger ? 'bg-danger-50 text-danger-600' : 'bg-slate-100 text-slate-600'}`} aria-hidden="true">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {showChevron && <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />}
    </button>
  );
}

export function AvatarImage({ size = 28, className = '' }: { size?: number; className?: string }) {
  const { appUser, user } = useAuth();
  const photo = appUser?.photoURL || user?.photoURL;
  if (photo) {
    return <img src={photo} alt="" width={size} height={size} className={`rounded-full object-cover ${className}`} style={{ width: size, height: size }} referrerPolicy="no-referrer" />;
  }
  return <UserCircle size={size - 4} aria-hidden="true" className={className} />;
}

/**
 * Account overflow: a 44px "more" button that opens a bottom sheet (centred dialog from sm up) with the
 * account destinations as equal-height rows. Users / History are only offered to roles that may manage
 * users; Profile and Sign out are always present.
 */
export function AccountMenu({ onSignOut }: { onSignOut: () => void | Promise<void> }) {
  const navigate = useNavigate();
  const { appUser, user } = useAuth();
  const { canManageUsers } = usePermissions();
  const [open, setOpen] = useState(false);

  const roleLabel = appUser ? ROLE_PERMISSIONS[appUser.role]?.label : undefined;
  const displayName = appUser?.displayName || user?.displayName || 'Account';
  const email = appUser?.email || user?.email;

  const go = (path: string) => { setOpen(false); navigate(path); };
  const signOut = () => { setOpen(false); void onSignOut(); };

  return (
    <>
      <IconButton
        aria-label="More"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="More"
        onClick={() => setOpen(true)}
        className={HEADER_ICON_BUTTON}
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </IconButton>

      <Modal isOpen={open} onClose={() => setOpen(false)} title="Account" size="sm">
        <div className="-mx-4 -mt-4 sm:-mx-5 sm:-mt-5">
          <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-slate-500">
              <AvatarImage size={40} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-slate-950">{displayName}</p>
              <p className="truncate text-xs text-slate-500">{[roleLabel, email].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            <MenuRow icon={<UserCircle size={18} />} label="Profile" onClick={() => go('/profile')} />
            {canManageUsers && <MenuRow icon={<Archive size={18} />} label="History" onClick={() => go('/archives')} />}
            {canManageUsers && <MenuRow icon={<ShieldCheck size={18} />} label="Users" onClick={() => go('/users')} />}
          </div>
          <div className="mt-2 border-t border-slate-200 pt-1">
            <MenuRow icon={<LogOut size={18} />} label="Sign out" onClick={signOut} tone="danger" showChevron={false} />
          </div>
        </div>
      </Modal>
    </>
  );
}
