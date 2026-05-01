import { ref, get, set, update, onValue, off } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import { AdminRequest, AppUser } from '../types/auth';
import { updateUserRole } from './authStore';

/**
 * Admin Request store — manages admin access requests in Firebase RTDB.
 * Data stored at `adminRequests/{uid}`.
 * Plain exported functions (no Zustand) — same pattern as authStore.
 */

/** Strip undefined values to prevent Firebase write failures */
function cleanForFirebase(obj: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

/** Submit an admin access request */
export async function submitAdminRequest(user: AppUser): Promise<{ ok: boolean; error?: string }> {
  const db = getFirebaseDatabase();
  if (!db) return { ok: false, error: 'Firebase not configured' };

  if (!user.uid) {
    return { ok: false, error: 'User ID is missing' };
  }

  try {
    // Check if a pending request already exists
    const existingSnap = await get(ref(db, `adminRequests/${user.uid}`));
    if (existingSnap.exists()) {
      const existing = existingSnap.val() as AdminRequest;
      if (existing.status === 'pending') {
        return { ok: false, error: 'You already have a pending admin request' };
      }
    }

    const request = cleanForFirebase({
      uid: user.uid,
      displayName: user.displayName || null,
      email: user.email || null,
      status: 'pending',
      requestedAt: new Date().toISOString(),
    });

    await set(ref(db, `adminRequests/${user.uid}`), request);
    return { ok: true };
  } catch (err: unknown) {
    console.error('Failed to submit admin request:', err);
    // Provide a user-friendly error message based on common Firebase errors
    const e = err as { code?: string; message?: string } | null;
    const code = e?.code || '';
    if (code === 'PERMISSION_DENIED' || code.includes('permission')) {
      return { ok: false, error: 'Permission denied. Please contact an owner directly.' };
    }
    if (code === 'NETWORK_ERROR' || code.includes('network')) {
      return { ok: false, error: 'Network error. Check your connection and try again.' };
    }
    return { ok: false, error: e?.message || 'Failed to submit request. Please try again.' };
  }
}

/** Get the current user's admin request (if any) */
export async function getMyAdminRequest(uid: string): Promise<AdminRequest | null> {
  const db = getFirebaseDatabase();
  if (!db) return null;
  try {
    const snap = await get(ref(db, `adminRequests/${uid}`));
    return snap.exists() ? (snap.val() as AdminRequest) : null;
  } catch (err) {
    console.error('Failed to fetch admin request:', err);
    return null;
  }
}

/** Subscribe to all pending admin requests (for owners) */
export function subscribeToPendingRequests(
  callback: (requests: AdminRequest[]) => void
): () => void {
  const db = getFirebaseDatabase();
  if (!db) return () => {};

  const requestsRef = ref(db, 'adminRequests');
  onValue(
    requestsRef,
    (snap) => {
      if (!snap.exists()) {
        callback([]);
        return;
      }
      const data = snap.val() as Record<string, AdminRequest>;
      const pending = Object.values(data).filter((r) => r.status === 'pending');
      callback(pending);
    },
    (err) => {
      console.error('Failed to subscribe to admin requests:', err);
      callback([]);
    }
  );

  return () => off(requestsRef);
}

/** Approve an admin request — updates request status + promotes user role */
export async function approveAdminRequest(
  requestUid: string,
  adminUid: string
): Promise<boolean> {
  const db = getFirebaseDatabase();
  if (!db) return false;
  try {
    await update(ref(db, `adminRequests/${requestUid}`), {
      status: 'approved',
      resolvedAt: new Date().toISOString(),
      resolvedBy: adminUid,
    });
    // Promote user to admin role
    await updateUserRole(requestUid, 'admin');
    return true;
  } catch (err) {
    console.error('Failed to approve admin request:', err);
    return false;
  }
}

/** Deny an admin request */
export async function denyAdminRequest(
  requestUid: string,
  adminUid: string
): Promise<boolean> {
  const db = getFirebaseDatabase();
  if (!db) return false;
  try {
    await update(ref(db, `adminRequests/${requestUid}`), {
      status: 'denied',
      resolvedAt: new Date().toISOString(),
      resolvedBy: adminUid,
    });
    return true;
  } catch (err) {
    console.error('Failed to deny admin request:', err);
    return false;
  }
}
