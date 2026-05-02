import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../components/AuthContext';
import { Card, CardHeader } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { ToastContainer } from '../components/common/Toast';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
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
      setUsers([]);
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
      addToast({ type: 'success', message: `Role updated to ${ROLE_PERMISSIONS[newRole].emoji} ${ROLE_PERMISSIONS[newRole].label}` });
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
        <div className="text-center py-16">
          <Shield size={48} className="mx-auto text-slate-300 dark:text-slate-600 mb-4" />
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200 mb-2">Access Denied</h2>
          <p className="text-slate-500 dark:text-slate-400">Only owners can manage users.</p>
          {isStandalone && (
            <Button variant="ghost" className="mt-4" onClick={() => navigate('/')}>
              <ChevronLeft size={16} /> Back to Home
            </Button>
          )}
        </div>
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
    <div className="max-w-4xl mx-auto space-y-6">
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
          <Button variant="ghost" size="sm" onClick={loadUsers} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
          </Button>
        }
      />

      {/* Pending Admin Requests */}
      {pendingRequests.length > 0 && (
        <Card className="border-amber-200 dark:border-amber-700 bg-gradient-to-br from-amber-50 dark:from-amber-900/20 to-white dark:to-slate-800">
          <CardHeader
            title="🛡️ Pending Admin Requests"
            subtitle={`${pendingRequests.length} user${pendingRequests.length === 1 ? '' : 's'} requesting admin access`}
          />
          <div className="space-y-2">
            {pendingRequests.map((r) => (
              <div key={r.uid} className="flex items-center gap-3 p-3 rounded-xl border border-amber-100 dark:border-amber-800/50 bg-white dark:bg-slate-800">
                <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-900/40 flex items-center justify-center text-sm font-bold text-amber-600 dark:text-amber-400 shrink-0">
                  {(r.displayName || r.email || '?')[0].toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm text-slate-900 dark:text-slate-100 truncate">
                    {r.displayName || 'No Name'}
                  </div>
                  {r.email && (
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{r.email}</div>
                  )}
                  <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                    Requested {new Date(r.requestedAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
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
          title="👥 User Management"
          subtitle={`${users.length} registered user${users.length === 1 ? '' : 's'}${users.length > 0 ? ` · ${activeLast30Days} active in the last 30 days` : ''}`}
        />

        {/* Role Legend */}
        <div className="flex flex-wrap gap-2 mb-5 p-3 rounded-xl bg-slate-50 dark:bg-slate-700/40">
          {ROLE_ORDER.map((key) => {
            const val = ROLE_PERMISSIONS[key];
            return (
            <div key={key} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span>{val.emoji}</span>
              <span className="font-medium">{val.label}</span>
              <span className="text-slate-400 dark:text-slate-500">— {val.description}</span>
            </div>
            );
          })}
        </div>

        {loading ? (
          <div className="text-center py-8 text-slate-500 dark:text-slate-400">Loading users...</div>
        ) : (
          <>
            {loadError && (
              <div className="mb-4 flex flex-col items-center justify-center gap-3 rounded-xl border border-amber-200 bg-amber-50/80 p-5 text-center text-slate-600 dark:border-amber-800/40 dark:bg-amber-900/20 dark:text-slate-300">
                <AlertTriangle size={32} className="text-amber-500" />
                <div>
                  <p className="font-semibold text-slate-800 dark:text-slate-100">Full user list could not be loaded</p>
                  <p className="mt-1 text-sm">{loadError}</p>
                </div>
                <Button variant="secondary" size="sm" onClick={loadUsers}>
                  <RefreshCw size={14} /> Try again
                </Button>
              </div>
            )}

            {users.length === 0 ? (
              <div className="text-center py-8 text-slate-500 dark:text-slate-400">No registered users</div>
            ) : (
              <div className="space-y-2">
            {users.map((u) => {
              const roleInfo = ROLE_PERMISSIONS[u.role];
              const isMe = u.uid === appUser.uid;
              const memberSince = u.createdAt ? formatDate(u.createdAt) : null;
              const lastLogin = u.lastLoginAt ? formatDateTime(u.lastLoginAt) : null;
              const lastLoginRelative = formatRelativeTimestamp(u.lastLoginAt);
              return (
                <div
                  key={u.uid}
                  className={`p-3 sm:p-4 rounded-xl border transition-colors ${
                    isMe ? 'border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-900/20' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {/* Avatar */}
                    {u.photoURL ? (
                      <img src={u.photoURL} alt={u.displayName || ''} className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-sm font-bold text-slate-500 dark:text-slate-400 shrink-0">
                        {(u.displayName || u.email || '?')[0].toUpperCase()}
                      </div>
                    )}

                    {/* Name & Role */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate text-sm">
                          {u.displayName || 'No Name'}
                        </span>
                        {isMe && <Badge variant="info" size="sm">You</Badge>}
                      </div>
                    </div>

                    {/* Role selector */}
                    <div className="flex items-center gap-2 shrink-0">
                      {isMe ? (
                        <Badge variant="purple">
                          <Crown size={12} /> {roleInfo.emoji} {roleInfo.label}
                        </Badge>
                      ) : (
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole)}
                          disabled={updatingId === u.uid}
                          className="text-xs font-medium px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40"
                        >
                          {ROLE_ORDER.map((roleKey) => {
                            const option = ROLE_PERMISSIONS[roleKey];
                            return (
                              <option key={roleKey} value={roleKey}>
                                {option.emoji} {option.label}
                              </option>
                            );
                          })}
                        </select>
                      )}
                    </div>
                  </div>

                  {/* Contact Info Row */}
                  <div className="mt-2 ml-[52px] flex flex-wrap gap-x-4 gap-y-1">
                    {u.email && (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <Mail size={12} className="text-primary-400 shrink-0" />
                        <span className="truncate">{u.email}</span>
                      </div>
                    )}
                    {u.phoneNumber ? (
                      <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <Phone size={12} className="text-green-500 shrink-0" />
                        <span>{u.phoneNumber}</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 italic">
                        <Phone size={12} className="shrink-0" />
                        <span>No phone added</span>
                      </div>
                    )}
                  </div>

                  <div className="mt-2 ml-[52px] flex flex-wrap gap-2">
                    <div className="flex max-w-full items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-700/70 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                      <CalendarDays size={12} className="text-primary-500 shrink-0" />
                      <span className="min-w-0 break-words">Joined {memberSince || 'Unknown'}</span>
                    </div>
                    <div className="flex max-w-full items-center gap-1.5 rounded-full bg-slate-100 dark:bg-slate-700/70 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                      <Clock3 size={12} className="text-primary-500 shrink-0" />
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
            title="📋 Bulk Contact Actions"
            subtitle="Copy contact information to reach users about tournament updates"
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              onClick={handleCopyAllEmails}
              className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-900/20 hover:border-blue-200 dark:hover:border-blue-800 transition-colors text-left group"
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
              onClick={handleCopyAllPhones}
              className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-green-50 dark:hover:bg-green-900/20 hover:border-green-200 dark:hover:border-green-800 transition-colors text-left group"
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
              onClick={handleCopyAllContacts}
              className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-purple-50 dark:hover:bg-purple-900/20 hover:border-purple-200 dark:hover:border-purple-800 transition-colors text-left group"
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
