import { ref, get, set, update, onValue, off } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import { AdminRequest, AppUser } from '../types/auth';
import { updateUserRole } from './authStore';

/**
 * Admin Request store — manages admin access requests in Firebase RTDB.
 * Data stored at `adminRequests/{uid}`.
 * Plain exported functions (no Zustand) — same pattern as authStore.
 */

/** Submit an admin access request */
export async function submitAdminRequest(user: AppUser): Promise<boolean> {
  const db = getFirebaseDatabase();
  if (!db) return false;
  try {
    const request: AdminRequest = {
      uid: user.uid,
      displayName: user.displayName,
      email: user.email,
      status: 'pending',
      requestedAt: new Date().toISOString(),
    };
    // Don't include resolvedAt/resolvedBy — Firebase rejects undefined
    await set(ref(db, `adminRequests/${user.uid}`), request);
    return true;
  } catch (err) {
    console.error('Failed to submit admin request:', err);
    return false;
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

/** Subscribe to all pending admin requests (for admins) */
export function subscribeToPendingRequests(
  callback: (requests: AdminRequest[]) => void
): () => void {
  const db = getFirebaseDatabase();
  if (!db) return () => {};

  const requestsRef = ref(db, 'adminRequests');
  onValue(requestsRef, (snap) => {
    if (!snap.exists()) {
      callback([]);
      return;
    }
    const data = snap.val() as Record<string, AdminRequest>;
    const pending = Object.values(data).filter((r) => r.status === 'pending');
    callback(pending);
  });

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
