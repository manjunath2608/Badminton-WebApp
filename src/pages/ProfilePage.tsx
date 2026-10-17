import { useState, useEffect } from 'react';
import { useAuth } from '../components/AuthContext';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ROLE_PERMISSIONS, AdminRequest } from '../types/auth';
import { useNavigate } from 'react-router-dom';
import { LogOut, Shield, Mail, Clock, User, Phone, Save, ShieldCheck, AlertTriangle, Check, Lock, XCircle, Hourglass } from 'lucide-react';
import { formatDate } from '../utils/formatters';
import { AccountPageFrame } from '../components/AccountPageFrame';
import { updateUserPhone } from '../stores/authStore';
import { submitAdminRequest, getMyAdminRequest } from '../stores/adminRequestStore';
import { useToastStore } from '../stores/toastStore';

export function ProfilePage() {
  const { user, appUser, signOut } = useAuth();
  const navigate = useNavigate();
  const addToast = useToastStore((s) => s.addToast);

  const [phone, setPhone] = useState<string | undefined>(undefined);
  const [savingPhone, setSavingPhone] = useState(false);
  const [adminReq, setAdminReq] = useState<AdminRequest | null>(null);
  const [submittingReq, setSubmittingReq] = useState(false);

  useEffect(() => {
    const uid = appUser?.uid || user?.uid;
    const role = appUser?.role;
    if (uid && role !== 'admin' && role !== 'owner') {
      getMyAdminRequest(uid).then(setAdminReq);
    }
  }, [appUser?.uid, appUser?.role, user?.uid]);

  // Need at least Firebase Auth user to show anything
  if (!user) return null;

  // Derive display values — prefer appUser (RTDB profile), fall back to Firebase Auth user
  const displayName = appUser?.displayName || user.displayName || 'User';
  const displayEmail = appUser?.email || user.email || '';
  const displayPhoto = appUser?.photoURL || user.photoURL || null;
  const displayRole = appUser?.role || null;
  const roleInfo = displayRole ? ROLE_PERMISSIONS[displayRole] : null;
  const hasProfile = !!appUser;
  const phoneValue = phone ?? appUser?.phoneNumber ?? '';
  const canRequestAdmin = displayRole !== 'admin' && displayRole !== 'owner';

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const handleRequestAdmin = async () => {
    // Build a minimal AppUser from available data for the request
    const requestUser = appUser || {
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      photoURL: user.photoURL,
      phoneNumber: null,
      role: 'viewer' as const,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    setSubmittingReq(true);
    const result = await submitAdminRequest(requestUser);
    if (result.ok) {
      addToast({ type: 'success', message: 'Admin access requested! An owner will review it.' });
      setAdminReq({ uid: requestUser.uid, displayName: requestUser.displayName, email: requestUser.email, status: 'pending', requestedAt: new Date().toISOString() });
    } else {
      addToast({ type: 'error', message: result.error || 'Failed to submit request' });
    }
    setSubmittingReq(false);
  };

  const handleSavePhone = async () => {
    const uid = appUser?.uid || user.uid;
    setSavingPhone(true);
    const ok = await updateUserPhone(uid, phoneValue.trim());
    if (ok) {
      addToast({ type: 'success', message: 'Phone number saved' });
    } else {
      addToast({ type: 'error', message: 'Failed to save phone number' });
    }
    setSavingPhone(false);
  };

  return (
    <AccountPageFrame width="form">
    <PageHeader
      title="Profile"
      description={displayEmail || 'Manage your Shuttle Smashers profile, contact details, and tournament permissions.'}
      meta={
        <>
          <HeaderChip>{roleInfo ? roleInfo.label : 'Viewer'}</HeaderChip>
          <HeaderChip>{hasProfile ? 'Profile synced' : 'Profile syncing'}</HeaderChip>
        </>
      }
      actions={
        <Button variant="danger" onClick={handleSignOut}>
          <LogOut size={16} /> Sign Out
        </Button>
      }
    />

    {/* Profile not synced warning */}
    {!hasProfile && (
      <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
        <AlertTriangle size={20} className="text-amber-500 shrink-0 mt-0.5" />
        <div>
          <p className="font-medium text-amber-800 text-sm">Profile not fully synced</p>
          <p className="text-xs text-amber-700 mt-0.5">
            Your profile hasn't synced with the database yet. You can still request admin access below. An owner can grant you permissions from User Management.
          </p>
        </div>
      </div>
    )}

    {/* Profile Card */}
    <Card>
      <div className="flex items-center gap-4 mb-6">
        {displayPhoto ? (
          <img
            src={displayPhoto}
            alt={displayName}
            className="w-16 h-16 rounded-full border-2 border-slate-200 object-cover"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-16 h-16 rounded-full bg-primary-100 flex items-center justify-center text-2xl font-bold text-primary-600">
            {(displayName || displayEmail || '?')[0].toUpperCase()}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="type-section-title truncate text-lg">
            {displayName}
          </p>
          <p className="text-sm text-slate-500 truncate">
            {displayEmail}
          </p>
          <div className="mt-1">
            {roleInfo ? (
              <Badge variant={displayRole === 'owner' || displayRole === 'admin' ? 'purple' : displayRole === 'editor' ? 'warning' : 'info'}>
                {roleInfo.label}
              </Badge>
            ) : (
              <Badge variant="info">Viewer</Badge>
            )}
          </div>
        </div>
      </div>

      {/* Info */}
      <div className="p-4 rounded-xl bg-slate-50 space-y-3">
        {roleInfo && (
          <div className="flex items-start gap-2 text-sm text-slate-600">
            <Shield size={16} className="mt-0.5 shrink-0 text-primary-500" />
            <span className="font-medium">Role:</span>
            <span className="min-w-0 break-words">{roleInfo.label} — {roleInfo.description}</span>
          </div>
        )}
        <div className="flex items-start gap-2 text-sm text-slate-600">
          <Mail size={16} className="mt-0.5 shrink-0 text-primary-500" />
          <span className="font-medium">Email:</span>
          <span className="min-w-0 break-all">{displayEmail || 'Not set'}</span>
        </div>
        <div className="flex items-start gap-2 text-sm text-slate-600">
          <User size={16} className="mt-0.5 shrink-0 text-primary-500" />
          <span className="font-medium">Provider:</span>
          <span>{user.providerData?.[0]?.providerId === 'google.com' ? 'Google' : 'Email and password'}</span>
        </div>
        {appUser?.createdAt && (
          <div className="flex items-start gap-2 text-sm text-slate-600">
            <Clock size={16} className="mt-0.5 shrink-0 text-primary-500" />
            <span className="font-medium">Member since:</span>
            <span>{formatDate(appUser.createdAt)}</span>
          </div>
        )}
      </div>
    </Card>

    {/* Phone Number Card */}
    <Card>
      <CardHeader title="Contact Info" subtitle="Add your phone number so tournament organizers can reach you" />
      <div className="flex gap-3">
        <div className="relative min-w-0 flex-1">
          <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="tel"
            value={phoneValue}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+46 70 123 4567"
            className="min-h-11 w-full pl-9 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-base sm:text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-100 outline-none bg-white placeholder:text-slate-400"
          />
        </div>
        <Button
          size="md"
          onClick={handleSavePhone}
          loading={savingPhone}
          disabled={savingPhone || phoneValue.trim() === (appUser?.phoneNumber || '')}
        >
          <Save size={16} /> Save
        </Button>
      </div>
    </Card>

    {/* Permissions Card — only show when we have role info */}
    {roleInfo && (
      <Card>
        <CardHeader title="Your Permissions" subtitle={`What you can do as ${roleInfo.label}`} />
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: 'Create tournaments', value: roleInfo.canCreateTournament },
            { label: 'Delete tournaments', value: roleInfo.canDeleteTournament },
            { label: 'Edit settings', value: roleInfo.canEditSettings },
            { label: 'Manage teams', value: roleInfo.canManageTeams },
            { label: 'Enter scores', value: roleInfo.canEditScores },
            { label: 'Manage groups', value: roleInfo.canManageGroups },
            { label: 'Manage knockout', value: roleInfo.canManageKnockout },
            { label: 'Manage courts', value: roleInfo.canManageCourts },
            { label: 'Manage users', value: roleInfo.canManageUsers },
            { label: 'View tournaments', value: roleInfo.canViewTournament },
            { label: 'Share tournaments', value: roleInfo.canShareTournament },
          ].map(({ label, value }) => (
            <div key={label} className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg ${value ? 'bg-green-50 text-green-700' : 'bg-slate-50 text-slate-500'}`}>
              {value ? <Check size={14} className="shrink-0" /> : <Lock size={14} className="shrink-0" />}
              <span>{label}</span>
            </div>
          ))}
        </div>
      </Card>
    )}

    {/* Request Admin Access — show for non-admin, non-owner users */}
    {canRequestAdmin && (
      <Card>
        <CardHeader title="Admin Access" subtitle="Request elevated permissions to manage tournaments" />
        {!adminReq || adminReq.status === 'denied' ? (
          <div className="space-y-3">
            {adminReq?.status === 'denied' && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-red-50 text-sm text-red-700">
                <XCircle size={16} className="shrink-0" />
                <span>Your previous request was denied. You can submit a new one if needed.</span>
              </div>
            )}
            <div className="flex items-center gap-3">
              <ShieldCheck size={20} className="text-slate-400 shrink-0" />
              <p className="text-sm text-slate-600">
                Admin access lets you create tournaments and edit tournament settings. An owner will review your request.
              </p>
            </div>
            <Button onClick={handleRequestAdmin} loading={submittingReq} disabled={submittingReq}>
              <ShieldCheck size={16} /> {adminReq?.status === 'denied' ? 'Request Again' : 'Request Admin Access'}
            </Button>
          </div>
        ) : adminReq.status === 'pending' ? (
          <div className="flex items-center gap-3 p-4 rounded-xl bg-amber-50">
            <Hourglass size={22} className="shrink-0 text-amber-500" />
            <div>
              <p className="font-medium text-amber-800">Request Pending</p>
              <p className="text-sm text-amber-700 mt-0.5">
                Your admin request is being reviewed. You'll be promoted automatically once approved.
              </p>
            </div>
          </div>
        ) : null}
      </Card>
    )}

    </AccountPageFrame>
  );
}
