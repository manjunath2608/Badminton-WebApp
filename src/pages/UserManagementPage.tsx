import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../components/AuthContext';
import { Card, CardHeader } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { EmptyState } from '../components/common/EmptyState';
import { Skeleton } from '../components/common/Skeleton';
import { ToastContainer } from '../components/common/Toast';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ActionRow } from '../components/common/ActionRow';
import { AppUser, AdminRequest, UserRole, ROLE_ORDER, ROLE_PERMISSIONS } from '../types/auth';
import { getAllUsers, subscribeToUsers, updateUserRole } from '../stores/authStore';
import { subscribeToPendingRequests, approveAdminRequest, denyAdminRequest } from '../stores/adminRequestStore';
import { useToastStore } from '../stores/toastStore';
import { formatDistanceToNow } from 'date-fns';
import { AlertTriangle, Shield, Users, Crown, ChevronLeft, Mail, Phone, Copy, RefreshCw, ShieldCheck, CalendarDays, Clock3, X as XIcon } from 'lucide-react';
import { AppBackground } from '../components/AppBackground';
import { formatDate, formatDateTime } from '../utils/formatters';

function parseIsoDate(value?: string | null): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatRelativeTimestamp(value?: string | null): string | null {
  const date = parseIsoDate(value);
  return date ? formatDistanceToNow(date, { addSuffix: true }) : null;
}

function sortUsersByCreatedAt(users: AppUser[]): AppUser[] {
  return [...users].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
}

function includeCurrentOwner(users: AppUser[], currentOwner: AppUser | null | undefined): AppUser[] {
  if (!currentOwner || currentOwner.role !== 'owner') return sortUsersByCreatedAt(users);

  const hasCurrentOwner = users.some((user) => user.uid === currentOwner.uid);
  return sortUsersByCreatedAt(hasCurrentOwner ? users : [currentOwner, ...users]);
}

function userLoadErrorMessage(error: unknown): string {
  const details = error && typeof error === 'object' ? error as { code?: string; message?: string } : {};
  const raw = `${details.code || ''} ${details.message || ''}`.toLowerCase();

  if (raw.includes('permission')) {
    return 'Firebase denied access to the full user list. Your owner profile is shown, but the deployed database rules or stored owner record still need the owner-compatible admin shape.';
  }

  return 'Could not load user profiles. Check the connection and try again.';
}

export function UserManagementPage() {
  const { appUser } = useAuth();
  const navigate = useNavigate();
  const { id: tournamentId } = useParams<{ id: string }>();
  const addToast = useToastStore((s) => s.addToast);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [pendingRequests, setPendingRequests] = useState<AdminRequest[]>([]);
  const [processingReqUid, setProcessingReqUid] = useState<string | null>(null);
  const [activeCutoff] = useState(() => Date.now() - 30 * 24 * 60 * 60 * 1000);

  // Whether this is rendered as a standalone page (not inside tournament layout)
  const isStandalone = !tournamentId;

  async function loadUsers() {
    if (appUser?.role !== 'owner') return;

    setLoading(true);
    setLoadError(null);
    try {
      const all = await getAllUsers();
      setUsers(includeCurrentOwner(all, appUser));
    } catch (error) {
      console.error('Failed to load users:', error);
      setUsers(includeCurrentOwner([], appUser));
      setLoadError(userLoadErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (appUser?.role !== 'owner') {
      setUsers([]);
      setLoading(false);
      setLoadError(null);
      return;
    }

    setLoading(true);
    setLoadError(null);

    const unsubscribe = subscribeToUsers(
      (all) => {
        setUsers(includeCurrentOwner(all, appUser));
        setLoading(false);
        setLoadError(null);
      },
      (error) => {
        console.error('Failed to subscribe to users:', error);
        setUsers(includeCurrentOwner([], appUser));
        setLoadError(userLoadErrorMessage(error));
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [appUser]);

  // Subscribe to pending admin requests
  useEffect(() => {
    if (appUser?.role !== 'owner') return;
    const unsub = subscribeToPendingRequests(setPendingRequests);
    return unsub;
  }, [appUser?.role]);

  const handleApproveRequest = async (uid: string) => {
    if (!appUser) return;
    setProcessingReqUid(uid);
    const ok = await approveAdminRequest(uid, appUser.uid);
    if (ok) {
      addToast({ type: 'success', message: 'Admin request approved! User has been promoted.' });
      void loadUsers(); // Refresh user list to show new role
    } else {
      addToast({ type: 'error', message: 'Failed to approve request' });
    }
    setProcessingReqUid(null);
  };

  const handleDenyRequest = async (uid: string) => {
    if (!appUser) return;
    setProcessingReqUid(uid);
    const ok = await denyAdminRequest(uid, appUser.uid);
    if (ok) {
      addToast({ type: 'success', message: 'Admin request denied' });
    } else {
      addToast({ type: 'error', message: 'Failed to deny request' });
    }
    setProcessingReqUid(null);
  };

  const handleRoleChange = async (uid: string, newRole: UserRole) => {
    if (uid === appUser?.uid) {
      addToast({ type: 'error', message: "You can't change your own role" });
      return;
    }

    setUpdatingId(uid);
    const ok = await updateUserRole(uid, newRole);
    if (ok) {
      setUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, role: newRole } : u)));
      addToast({ type: 'success', message: `Role updated to ${ROLE_PERMISSIONS[newRole].label}` });
    } else {
      addToast({ type: 'error', message: 'Failed to update role' });
    }
    setUpdatingId(null);
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      addToast({ type: 'success', message: `${label} copied to clipboard!` });
    } catch {
      addToast({ type: 'error', message: 'Failed to copy to clipboard' });
    }
  };

  const handleCopyAllEmails = () => {
    const emails = users.filter((u) => u.email).map((u) => u.email!);
    if (emails.length === 0) {
      addToast({ type: 'error', message: 'No email addresses found' });
      return;
    }
    copyToClipboard(emails.join(', '), `${emails.length} email${emails.length === 1 ? '' : 's'}`);
  };

  const handleCopyAllPhones = () => {
    const phones = users.filter((u) => u.phoneNumber).map((u) => u.phoneNumber!);
    if (phones.length === 0) {
      addToast({ type: 'error', message: 'No phone numbers found. Users can add their phone in Profile.' });
      return;
    }
    copyToClipboard(phones.join(', '), `${phones.length} phone number${phones.length === 1 ? '' : 's'}`);
  };

  const handleCopyAllContacts = () => {
    const lines = users.map((u) => {
      const name = u.displayName || 'No Name';
      const email = u.email || 'No email';
      const phone = u.phoneNumber || 'No phone';
      return `${name} | ${email} | ${phone}`;
    });
    if (lines.length === 0) {
      addToast({ type: 'error', message: 'No users found' });
      return;
    }
    copyToClipboard(lines.join('\n'), `${lines.length} contact${lines.length === 1 ? '' : 's'}`);
  };

  if (!appUser || appUser.role !== 'owner') {
    return (
      <div className={isStandalone ? 'min-h-screen bg-slate-50 dark:bg-slate-900 flex items-center justify-center' : ''}>
        <Card className="mx-auto max-w-md">
          <EmptyState
            icon={Shield}
            title="Access Denied"
            description="Only owners can manage users."
            action={isStandalone && (
            <Button variant="ghost" className="mt-4" onClick={() => navigate('/')}>
              <ChevronLeft size={16} /> Back to Home
            </Button>
            )}
          />
        </Card>
      </div>
    );
  }

  const emailCount = users.filter((u) => u.email).length;
  const phoneCount = users.filter((u) => u.phoneNumber).length;
  const activeLast30Days = users.filter((u) => {
    const lastLogin = parseIsoDate(u.lastLoginAt);
    return lastLogin ? lastLogin.getTime() >= activeCutoff : false;
  }).length;

  const content = (
    <div className="mx-auto max-w-5xl space-y-6">
      {/* Back button (standalone only) */}
      {isStandalone && (
        <button
          onClick={() => navigate('/')}
          className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors mb-2"
        >
          <ChevronLeft size={16} /> Back to Home
        </button>
      )}

      <PageHeader
        eyebrow="Owner"
        title="User Management"
        description="Review access, contact details, and recent activity for everyone using the tournament app."
        icon={Users}
        meta={
          loadError ? (
            <HeaderChip>User load failed</HeaderChip>
          ) : (
            <>
              <HeaderChip>{users.length} users</HeaderChip>
              <HeaderChip>{activeLast30Days} active in 30 days</HeaderChip>
              <HeaderChip>{emailCount} emails · {phoneCount} phones</HeaderChip>
            </>
          )
        }
        actions={
          <ActionRow align="end">
            <Button variant="secondary" size="sm" onClick={loadUsers} disabled={loading}>
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
            </Button>
          </ActionRow>
        }
      />

      {/* Pending Admin Requests */}
      {pendingRequests.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-800/60 dark:bg-amber-900/15">
          <CardHeader
            title="Pending Admin Requests"
            subtitle={`${pendingRequests.length} user${pendingRequests.length === 1 ? '' : 's'} requesting admin access`}
            action={<Badge variant="warning">{pendingRequests.length} pending</Badge>}
          />
          <div className="space-y-3">
            {pendingRequests.map((r) => (
              <div key={r.uid} className="flex flex-col gap-3 rounded-lg border border-amber-100 bg-white p-3 transition-colors hover:border-amber-200 hover:bg-amber-50/60 dark:border-amber-800/50 dark:bg-slate-900/70 dark:hover:border-amber-700/70 dark:hover:bg-amber-900/20 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-bold text-amber-600 dark:bg-amber-900/40 dark:text-amber-400">
                    {(r.displayName || r.email || '?')[0].toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {r.displayName || 'No Name'}
                    </div>
                    {r.email && (
                      <div className="truncate text-xs text-slate-500 dark:text-slate-400">{r.email}</div>
                    )}
                    <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                      Requested {new Date(r.requestedAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleApproveRequest(r.uid)}
                    loading={processingReqUid === r.uid}
                    disabled={processingReqUid === r.uid}
                  >
                    <ShieldCheck size={14} /> Approve
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => handleDenyRequest(r.uid)}
                    loading={processingReqUid === r.uid}
                    disabled={processingReqUid === r.uid}
                  >
                    <XIcon size={14} /> Deny
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Users Card */}
      <Card>
        <CardHeader
          title="User Directory"
          subtitle={`${users.length} registered user${users.length === 1 ? '' : 's'}${users.length > 0 ? ` · ${activeLast30Days} active in the last 30 days` : ''}`}
          action={<Badge variant="default">{ROLE_ORDER.length} roles</Badge>}
        />

        {/* Role Legend */}
        <div className="mb-5 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50 sm:grid-cols-2">
          {ROLE_ORDER.map((key) => {
            const val = ROLE_PERMISSIONS[key];
            return (
              <div key={key} className="flex min-w-0 items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <Badge variant={key} className="shrink-0">{val.label}</Badge>
                <span className="min-w-0 truncate text-slate-500 dark:text-slate-400">{val.description}</span>
              </div>
            );
          })}
        </div>

        {loading ? (
          <div className="space-y-3" aria-label="Loading users">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800 sm:p-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-full" />
                  <div className="min-w-0 flex-1">
                    <Skeleton className="mb-2 h-4 w-40" />
                    <Skeleton className="h-3 w-56 max-w-full" />
                  </div>
                  <Skeleton className="hidden h-8 w-28 sm:block" />
                </div>
                <div className="mt-3 flex flex-wrap gap-2 pl-[52px]">
                  <Skeleton className="h-6 w-28 rounded-full" />
                  <Skeleton className="h-6 w-40 rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <>
            {loadError && (
              <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50/80 p-4 text-slate-600 dark:border-amber-800/40 dark:bg-amber-900/20 dark:text-slate-300">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex min-w-0 gap-3">
                    <AlertTriangle size={24} className="mt-0.5 shrink-0 text-amber-500" />
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">Full user list could not be loaded</p>
                      <p className="mt-1 text-sm leading-relaxed">{loadError}</p>
                    </div>
                  </div>
                  <Button variant="secondary" size="sm" onClick={loadUsers} className="shrink-0">
                    <RefreshCw size={14} /> Try again
                  </Button>
                </div>
              </div>
            )}

            {users.length === 0 ? (
              <EmptyState icon={Users} title="No registered users" description="New users will appear here after they sign in to the tournament app." />
            ) : (
              <div className="space-y-3">
                {users.map((u) => {
                  const roleInfo = ROLE_PERMISSIONS[u.role];
                  const isMe = u.uid === appUser.uid;
                  const memberSince = u.createdAt ? formatDate(u.createdAt) : null;
                  const lastLogin = u.lastLoginAt ? formatDateTime(u.lastLoginAt) : null;
                  const lastLoginRelative = formatRelativeTimestamp(u.lastLoginAt);
                  return (
                    <div
                      key={u.uid}
                      className={`rounded-lg border p-3 transition-colors sm:p-4 ${
                        isMe
                          ? 'border-primary-200 bg-primary-50/50 hover:border-primary-300 dark:border-primary-800 dark:bg-primary-900/20 dark:hover:border-primary-700'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-700 dark:bg-slate-800 dark:hover:border-slate-600 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div className="flex min-w-0 flex-1 items-start gap-3">
                          {u.photoURL ? (
                            <img src={u.photoURL} alt={u.displayName || ''} className="h-10 w-10 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-500 dark:bg-slate-700 dark:text-slate-400">
                              {(u.displayName || u.email || '?')[0].toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                {u.displayName || 'No Name'}
                              </span>
                              {isMe && <Badge variant="info" size="sm">You</Badge>}
                            </div>

                            <div className="mt-2 grid gap-1.5 text-xs text-slate-500 dark:text-slate-400 sm:grid-cols-2">
                              {u.email ? (
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <Mail size={12} className="shrink-0 text-primary-400" />
                                  <span className="min-w-0 truncate">{u.email}</span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 italic text-slate-400 dark:text-slate-500">
                                  <Mail size={12} className="shrink-0" />
                                  <span>No email added</span>
                                </div>
                              )}
                              {u.phoneNumber ? (
                                <div className="flex min-w-0 items-center gap-1.5">
                                  <Phone size={12} className="shrink-0 text-green-500" />
                                  <span className="min-w-0 truncate">{u.phoneNumber}</span>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5 italic text-slate-400 dark:text-slate-500">
                                  <Phone size={12} className="shrink-0" />
                                  <span>No phone added</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2 md:justify-end">
                          {isMe ? (
                            <Badge variant="purple">
                              <Crown size={12} /> {roleInfo.label}
                            </Badge>
                          ) : (
                            <select
                              value={u.role}
                              onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole)}
                              disabled={updatingId === u.uid}
                              className="min-h-9 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 outline-none transition-colors hover:border-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-500 dark:focus:ring-primary-900/40"
                            >
                              {ROLE_ORDER.map((roleKey) => {
                                const option = ROLE_PERMISSIONS[roleKey];
                                return (
                                  <option key={roleKey} value={roleKey}>
                                    {option.label}
                                  </option>
                                );
                              })}
                            </select>
                          )}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-2 md:pl-[52px]">
                        <div className="flex max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-700/70 dark:text-slate-300">
                          <CalendarDays size={12} className="shrink-0 text-primary-500" />
                          <span className="min-w-0 break-words">Joined {memberSince || 'Unknown'}</span>
                        </div>
                        <div className="flex max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-700/70 dark:text-slate-300">
                          <Clock3 size={12} className="shrink-0 text-primary-500" />
                          <span className="min-w-0 break-words">
                            Last login {lastLogin || 'Unknown'}
                            {lastLoginRelative ? ` (${lastLoginRelative})` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </Card>

      {/* Bulk Contact Actions Card */}
      {!loading && users.length > 0 && (
        <Card>
          <CardHeader
            title="Bulk Contact Actions"
            subtitle="Copy contact information to reach users about tournament updates"
            action={<Badge variant="default">{emailCount + phoneCount} saved details</Badge>}
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={handleCopyAllEmails}
              className="group flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-left transition-all hover:border-blue-200 hover:bg-blue-50 hover:shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:hover:border-blue-800 dark:hover:bg-blue-900/20"
            >
              <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
                <Mail size={16} className="text-blue-600 dark:text-blue-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Copy All Emails</p>
                <p className="text-xs text-slate-400 dark:text-slate-500">{emailCount} email{emailCount === 1 ? '' : 's'}</p>
              </div>
              <Copy size={14} className="text-slate-300 dark:text-slate-600 group-hover:text-blue-400 transition-colors shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleCopyAllPhones}
              className="group flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-left transition-all hover:border-green-200 hover:bg-green-50 hover:shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:hover:border-green-800 dark:hover:bg-green-900/20"
            >
              <div className="w-9 h-9 rounded-lg bg-green-100 dark:bg-green-900/40 flex items-center justify-center shrink-0">
                <Phone size={16} className="text-green-600 dark:text-green-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Copy All Phones</p>
                <p className="text-xs text-slate-400 dark:text-slate-500">{phoneCount} phone{phoneCount === 1 ? '' : 's'}</p>
              </div>
              <Copy size={14} className="text-slate-300 dark:text-slate-600 group-hover:text-green-400 transition-colors shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleCopyAllContacts}
              className="group flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-left transition-all hover:border-purple-200 hover:bg-purple-50 hover:shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:hover:border-purple-800 dark:hover:bg-purple-900/20"
            >
              <div className="w-9 h-9 rounded-lg bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center shrink-0">
                <Users size={16} className="text-purple-600 dark:text-purple-400" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">Copy All Contacts</p>
                <p className="text-xs text-slate-400 dark:text-slate-500">Name | Email | Phone</p>
              </div>
              <Copy size={14} className="text-slate-300 dark:text-slate-600 group-hover:text-purple-400 transition-colors shrink-0" />
            </button>
          </div>
        </Card>
      )}

      {/* Info */}
      <div className="text-center space-y-1">
        <p className="text-xs text-slate-400 dark:text-slate-500">
          <Users size={14} className="inline mr-1" />
          Users can request admin access from their Profile page. The first owner must be assigned via Firebase Console.
          <br />
          Owners can promote or demote any other user.
        </p>
        <p className="text-xs text-slate-400 dark:text-slate-500">
          Users can add their phone number from their Profile page.
        </p>
      </div>
    </div>
  );

  // Standalone: wrap with full page layout
  if (isStandalone) {
    return (
      <div className="min-h-screen relative safe-area-pt">
        <AppBackground />
        <div className="p-4 sm:p-6 lg:p-8">
          {content}
        </div>
        <ToastContainer />
      </div>
    );
  }

  // Inside tournament layout: just return content
  return content;
}
