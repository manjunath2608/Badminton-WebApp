import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useNotificationStore } from '../stores/notificationStore';
import { useAuth } from './AuthContext';
import { AdminRequest } from '../types/auth';
import { subscribeToPendingRequests, approveAdminRequest, denyAdminRequest } from '../stores/adminRequestStore';
import { IconButton } from './common/IconButton';
import { Bell, BellOff, Volume2, VolumeX, Check, ShieldCheck, X as XIcon, UserPlus, Users, Handshake, AlertTriangle } from 'lucide-react';
import { useRegistrationNotificationStore } from '../stores/registrationNotificationStore';
import {
  browserNotificationSupport,
  requestBrowserNotificationPermission,
  type BrowserNotificationSupport,
} from '../utils/browserNotify';
import {
  canReceiveRegistrationNotifications,
  notificationTarget,
  unreadCount as countUnread,
  type RegistrationNotification,
} from '../utils/registrationNotifications';

const REGISTRATION_ICONS = { team: Users, solo: UserPlus, interest: Handshake, problem: AlertTriangle } as const;

function formatArrival(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function NotificationBell({ variant = 'ghost' }: { variant?: 'ghost' | 'outline' }) {
  const { id: tid } = useParams<{ id: string }>();
  const { notifications, enabled, soundEnabled, markRead, markAllRead, toggleEnabled, toggleSound, getUnreadCount } = useNotificationStore();
  const { appUser, isConfigured } = useAuth();
  const navigate = useNavigate();
  const registrationItems = useRegistrationNotificationStore((state) => state.items);
  const browserEnabled = useRegistrationNotificationStore((state) => state.browserEnabled);
  const markRegistrationRead = useRegistrationNotificationStore((state) => state.markRead);
  const markAllRegistrationsRead = useRegistrationNotificationStore((state) => state.markAllRead);
  const setBrowserEnabled = useRegistrationNotificationStore((state) => state.setBrowserEnabled);
  const [browserSupport, setBrowserSupport] = useState<BrowserNotificationSupport>(() => browserNotificationSupport());
  const [open, setOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [pendingRequests, setPendingRequests] = useState<AdminRequest[]>([]);
  const [processingUid, setProcessingUid] = useState<string | null>(null);

  const isOwner = appUser?.role === 'owner';
  const showRegistrations = !isConfigured || canReceiveRegistrationNotifications(appUser?.role);
  const visibleRegistrations = showRegistrations ? registrationItems : [];
  const registrationUnread = countUnread(visibleRegistrations);

  const bellUid = appUser?.uid || (isConfigured ? null : 'local-organizer');
  const loadRegistrations = useRegistrationNotificationStore((state) => state.load);
  useEffect(() => {
    if (showRegistrations && bellUid) loadRegistrations(bellUid);
  }, [showRegistrations, bellUid, loadRegistrations]);

  const openRegistration = (item: RegistrationNotification) => {
    markRegistrationRead(item.key);
    setOpen(false);
    navigate(notificationTarget(item));
  };

  // Permission is requested only from this click, never on load.
  const toggleBrowserNotifications = async () => {
    if (browserEnabled) {
      setBrowserEnabled(false);
      return;
    }
    const result = await requestBrowserNotificationPermission();
    setBrowserSupport(result);
    setBrowserEnabled(result === 'granted');
  };

  // Subscribe to pending admin requests (owners only)
  useEffect(() => {
    if (!isOwner) return;
    const unsub = subscribeToPendingRequests(setPendingRequests);
    return unsub;
  }, [isOwner]);

  const handleApprove = async (uid: string) => {
    if (!appUser) return;
    setProcessingUid(uid);
    await approveAdminRequest(uid, appUser.uid);
    setProcessingUid(null);
  };

  const handleDeny = async (uid: string) => {
    if (!appUser) return;
    setProcessingUid(uid);
    await denyAdminRequest(uid, appUser.uid);
    setProcessingUid(null);
  };

  const unreadCount = tid ? getUnreadCount(tid) : 0;
  const visiblePendingRequests = isOwner ? pendingRequests : [];
  const totalBadge = unreadCount + visiblePendingRequests.length + registrationUnread;
  const tournamentNotifs = tid ? notifications.filter((n) => n.tournamentId === tid).slice(0, 20) : [];

  // Calculate fixed position for dropdown based on bell button location
  const updatePosition = useCallback(() => {
    if (!bellRef.current) return;
    const rect = bellRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const dropdownWidth = Math.min(320, viewportWidth - 16);

    let left = rect.right - dropdownWidth; // align right edge with bell
    // If that pushes off the left edge, align left edge with bell instead
    if (left < 8) {
      left = rect.left;
    }
    // If still overflows right, center in viewport
    if (left + dropdownWidth > viewportWidth - 8) {
      left = Math.max(8, (viewportWidth - dropdownWidth) / 2);
    }

    setPos({ top: rect.bottom + 6, left });
  }, []);

  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        // Also check if click is inside the dropdown (which is a portal-like fixed element)
        const dropdown = document.getElementById('notification-dropdown');
        if (dropdown && dropdown.contains(e.target as Node)) return;
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  useEffect(() => {
    if (open) {
      updatePosition();
      window.addEventListener('resize', updatePosition);
      window.addEventListener('scroll', updatePosition, true);
      return () => {
        window.removeEventListener('resize', updatePosition);
        window.removeEventListener('scroll', updatePosition, true);
      };
    }
  }, [open, updatePosition]);

  return (
    <div ref={bellRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={totalBadge > 0 ? `Notifications, ${totalBadge} unread` : 'Notifications'}
        aria-expanded={open}
        className={`flex h-11 w-11 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
          variant === 'outline'
            ? 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100'
            : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200'
        }`}
      >
        {/* The badge is anchored to the icon (not the 44px tile) so it always sits on the bell's corner. */}
        <span className="relative inline-flex">
          <Bell size={variant === 'outline' ? 20 : 18} aria-hidden="true" />
          {totalBadge > 0 && (
            <span className="absolute -right-2 -top-2 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
              {totalBadge > 9 ? '9+' : totalBadge}
            </span>
          )}
        </span>
      </button>

      {open && (
        <div
          id="notification-dropdown"
          className="fixed w-[min(20rem,calc(100vw-1rem))] max-h-[min(24rem,calc(100dvh-5rem))] overscroll-contain bg-white dark:bg-slate-800 rounded-xl shadow-xl border border-slate-200 dark:border-slate-700 overflow-y-auto animate-fadeIn"
          style={{ zIndex: 9999, top: pos.top, left: pos.left }}
        >
          {/* Header */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-slate-100 bg-white py-1 pl-4 pr-1 dark:border-slate-700 dark:bg-slate-800">
            <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100">Notifications</h3>
            <div className="flex items-center">
              <IconButton
                onClick={toggleSound}
                aria-label={soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
                title={soundEnabled ? 'Mute sounds' : 'Unmute sounds'}
              >
                {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
              </IconButton>
              <IconButton
                onClick={toggleEnabled}
                aria-label={enabled ? 'Disable notifications' : 'Enable notifications'}
                title={enabled ? 'Disable notifications' : 'Enable notifications'}
              >
                {enabled ? <Bell size={16} /> : <BellOff size={16} />}
              </IconButton>
              {(unreadCount > 0 || registrationUnread > 0) && (
                <IconButton
                  onClick={() => { if (tid) markAllRead(tid); markAllRegistrationsRead(); }}
                  aria-label="Mark all read"
                  title="Mark all read"
                  className="hover:bg-primary-50 hover:text-primary-700"
                >
                  <Check size={16} />
                </IconButton>
              )}
            </div>
          </div>

          {showRegistrations && (
            <div className="border-b border-slate-100 dark:border-slate-700" data-testid="registration-notifications">
              <div className="flex items-center justify-between gap-2 bg-primary-50 px-4 py-2 dark:bg-primary-900/20">
                <span className="text-xs font-semibold uppercase tracking-wider text-primary-800 dark:text-primary-300">
                  Registrations{registrationUnread > 0 ? ` (${registrationUnread} new)` : ''}
                </span>
              </div>
              <div className="px-4 py-2 text-xs text-slate-600 dark:text-slate-300">
                {browserSupport === 'unsupported' ? (
                  <span>Browser alerts are not supported here. You still get these entries and an in-app alert while the app is open.</span>
                ) : browserSupport === 'denied' && !browserEnabled ? (
                  <span>Browser alerts are blocked in this browser&apos;s site settings.</span>
                ) : (
                  <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
                    <span>Browser alerts while this app is open</span>
                    <input
                      type="checkbox"
                      role="switch"
                      aria-label="Browser alerts for new registrations"
                      checked={browserEnabled}
                      onChange={() => { void toggleBrowserNotifications(); }}
                      className="h-5 w-5 shrink-0 cursor-pointer accent-primary-600"
                    />
                  </label>
                )}
              </div>
              {visibleRegistrations.length === 0 ? (
                <div className="px-4 pb-3 text-xs text-slate-500 dark:text-slate-400">No registration activity yet</div>
              ) : (
                visibleRegistrations.slice(0, 20).map((item) => {
                  const Icon = REGISTRATION_ICONS[item.kind];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => openRegistration(item)}
                      data-testid="registration-notification"
                      className={`min-h-11 w-full border-t border-slate-50 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:border-slate-700/50 dark:hover:bg-slate-700/50 ${!item.read ? 'bg-primary-50/50 dark:bg-primary-900/10' : ''}`}
                    >
                      <div className="flex items-start gap-2">
                        <Icon size={14} className={`mt-0.5 shrink-0 ${item.kind === 'problem' ? 'text-amber-600' : 'text-primary-600'}`} aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                          <div className={`text-sm text-slate-900 dark:text-slate-100 ${item.read ? '' : 'font-medium'}`}>{item.message}</div>
                          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{formatArrival(item.createdAt)}</div>
                        </div>
                        {!item.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary-500" aria-label="Unread" />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {/* Admin request alerts (owners only) */}
          {visiblePendingRequests.length > 0 && (
            <div className="border-b border-slate-100 dark:border-slate-700">
              <div className="px-4 py-2 bg-amber-50 dark:bg-amber-900/20">
                <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                  Admin Requests ({visiblePendingRequests.length})
                </span>
              </div>
              {visiblePendingRequests.map((r) => (
                <div key={r.uid} className="px-4 py-3 border-b border-slate-50 dark:border-slate-700/50 bg-amber-50/30 dark:bg-amber-900/10">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {r.displayName || r.email || r.uid}
                      </div>
                      {r.email && r.displayName && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.email}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <IconButton
                        onClick={() => handleApprove(r.uid)}
                        disabled={processingUid === r.uid}
                        aria-label={`Approve ${r.displayName || r.email || r.uid}`}
                        className="bg-green-100 text-green-700 hover:bg-green-200 hover:text-green-800 dark:bg-green-900/40 dark:text-green-400 dark:hover:bg-green-900/60"
                        title="Approve"
                      >
                        <ShieldCheck size={16} />
                      </IconButton>
                      <IconButton
                        onClick={() => handleDeny(r.uid)}
                        disabled={processingUid === r.uid}
                        aria-label={`Deny ${r.displayName || r.email || r.uid}`}
                        className="bg-red-100 text-red-700 hover:bg-red-200 hover:text-red-800 dark:bg-red-900/40 dark:text-red-400 dark:hover:bg-red-900/60"
                        title="Deny"
                      >
                        <XIcon size={16} />
                      </IconButton>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Notification list */}
          <div>
            {tournamentNotifs.length === 0 && visiblePendingRequests.length === 0 && !showRegistrations ? (
              <div className="text-center py-8 text-slate-400 dark:text-slate-500 text-sm">
                {tid ? 'No notifications yet' : 'No notifications — open a tournament to see match updates'}
              </div>
            ) : tournamentNotifs.length === 0 ? null : (
              tournamentNotifs.map((n) => (
                <button
                  key={n.id}
                  onClick={() => markRead(n.id)}
                  className={`min-h-11 w-full text-left px-4 py-3 border-b border-slate-50 dark:border-slate-700/50 hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors ${
                    !n.read ? 'bg-primary-50/50 dark:bg-primary-900/10' : ''
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {!n.read && <span className="w-2 h-2 bg-primary-500 rounded-full mt-1.5 shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{n.title}</div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{n.message}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                        {new Date(n.timestamp).toLocaleString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
