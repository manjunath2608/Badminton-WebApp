import { useEffect, useState } from 'react';
import { useAuth } from '../components/AuthProvider';
import { Card, CardHeader } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { AppUser, UserRole, ROLE_PERMISSIONS } from '../types/auth';
import { getAllUsers, updateUserRole } from '../stores/authStore';
import { useToastStore } from '../stores/toastStore';
import { Shield, Users, Crown } from 'lucide-react';

export function UserManagementPage() {
  const { appUser } = useAuth();
  const addToast = useToastStore((s) => s.addToast);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    loadUsers();
  }, []);

  const loadUsers = async () => {
    setLoading(true);
    const all = await getAllUsers();
    setUsers(all.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
    setLoading(false);
  };

  const handleRoleChange = async (uid: string, newRole: UserRole) => {
    if (uid === appUser?.uid) {
      addToast({ type: 'error', message: "⚠️ You can't change your own role" });
      return;
    }

    setUpdatingId(uid);
    const ok = await updateUserRole(uid, newRole);
    if (ok) {
      setUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, role: newRole } : u)));
      addToast({ type: 'success', message: `✅ Role updated to ${ROLE_PERMISSIONS[newRole].emoji} ${ROLE_PERMISSIONS[newRole].label}` });
    } else {
      addToast({ type: 'error', message: '❌ Failed to update role' });
    }
    setUpdatingId(null);
  };

  if (!appUser || appUser.role !== 'admin') {
    return (
      <div className="text-center py-16">
        <Shield size={48} className="mx-auto text-slate-300 dark:text-slate-600 mb-4" />
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200 mb-2">Access Denied</h2>
        <p className="text-slate-500 dark:text-slate-400">Only admins can manage users.</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Card>
        <CardHeader
          title="👥 User Management"
          subtitle={`${users.length} registered user${users.length === 1 ? '' : 's'}`}
          action={
            <Button variant="ghost" size="sm" onClick={loadUsers} disabled={loading}>
              Refresh
            </Button>
          }
        />

        {/* Role Legend */}
        <div className="flex flex-wrap gap-2 mb-5 p-3 rounded-xl bg-slate-50 dark:bg-slate-700/40">
          {(Object.entries(ROLE_PERMISSIONS) as [UserRole, typeof ROLE_PERMISSIONS[UserRole]][]).map(([key, val]) => (
            <div key={key} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span>{val.emoji}</span>
              <span className="font-medium">{val.label}</span>
              <span className="text-slate-400 dark:text-slate-500">— {val.description}</span>
            </div>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-8 text-slate-500 dark:text-slate-400">Loading users...</div>
        ) : users.length === 0 ? (
          <div className="text-center py-8 text-slate-500 dark:text-slate-400">No registered users</div>
        ) : (
          <div className="space-y-2">
            {users.map((u) => {
              const roleInfo = ROLE_PERMISSIONS[u.role];
              const isMe = u.uid === appUser.uid;
              return (
                <div
                  key={u.uid}
                  className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                    isMe ? 'border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-900/20' : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800'
                  }`}
                >
                  {/* Avatar */}
                  {u.photoURL ? (
                    <img src={u.photoURL} alt={u.displayName || ''} className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700" referrerPolicy="no-referrer" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-700 flex items-center justify-center text-sm font-bold text-slate-500 dark:text-slate-400">
                      {(u.displayName || u.email || '?')[0].toUpperCase()}
                    </div>
                  )}

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate text-sm">
                        {u.displayName || 'No Name'}
                      </span>
                      {isMe && <Badge variant="info" size="sm">You</Badge>}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{u.email}</p>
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
                        <option value="admin">👑 Admin</option>
                        <option value="editor">✏️ Editor</option>
                        <option value="viewer">👀 Viewer</option>
                      </select>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Info */}
      <div className="text-center">
        <p className="text-xs text-slate-400 dark:text-slate-500">
          <Users size={14} className="inline mr-1" />
          The first user to sign up is automatically assigned the Admin role.
          <br />
          Admins can promote or demote any other user.
        </p>
      </div>
    </div>
  );
}
