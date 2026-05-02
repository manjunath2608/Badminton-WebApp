import { ref, get, set, onValue, off } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import { AppUser, UserRole, normalizeUserRole, roleStoragePatch } from '../types/auth';

/**
 * Auth store utilities — manages user profiles in Firebase Realtime Database.
 * Not a Zustand store because auth state lives in AuthProvider (Firebase Auth).
 * This module handles RTDB user profile operations.
 */

type StoredUserProfile = Partial<AppUser> & Record<string, unknown>;

function optionalString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function existingTimestamp(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function roleUpdateProfile(uid: string, existing: StoredUserProfile, role: UserRole): StoredUserProfile {
  const now = new Date().toISOString();
  const rolePatch = roleStoragePatch(role);

  return {
    ...existing,
    uid,
    email: optionalString(existing.email),
    displayName: optionalString(existing.displayName),
    photoURL: optionalString(existing.photoURL),
    phoneNumber: optionalString(existing.phoneNumber),
    createdAt: existingTimestamp(existing.createdAt, now),
    lastLoginAt: existingTimestamp(existing.lastLoginAt, now),
    ...rolePatch,
  };
}

/** Fetch all users from Firebase RTDB */
export async function getAllUsers(): Promise<AppUser[]> {
  const db = getFirebaseDatabase();
  if (!db) return [];
  const snap = await get(ref(db, 'users'));
  if (!snap.exists()) return [];
  const data = snap.val() as Record<string, AppUser>;
  return Object.entries(data).map(([uid, user]) => ({
    ...user,
    uid: user.uid || uid,
    role: normalizeUserRole(user.role, user.isOwner),
  }));
}

/** Update a user's role */
export async function updateUserRole(uid: string, role: UserRole): Promise<boolean> {
  const db = getFirebaseDatabase();
  if (!db) return false;
  try {
    const userRef = ref(db, `users/${uid}`);
    const snap = await get(userRef);
    const existing = snap.exists() ? (snap.val() as StoredUserProfile) : {};
    await set(userRef, roleUpdateProfile(uid, existing, role));
    return true;
  } catch (err) {
    console.error('Failed to update user role:', err);
    return false;
  }
}

/** Subscribe to real-time user list updates */
export function subscribeToUsers(
  callback: (users: AppUser[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const db = getFirebaseDatabase();
  if (!db) return () => {};

  const usersRef = ref(db, 'users');
  onValue(
    usersRef,
    (snap) => {
      if (!snap.exists()) {
        callback([]);
        return;
      }
      const data = snap.val();
      callback(Object.entries(data as Record<string, AppUser>).map(([uid, user]) => ({
        ...user,
        uid: user.uid || uid,
        role: normalizeUserRole(user.role, user.isOwner),
      })));
    },
    (err) => {
      console.error('Failed to subscribe to users:', err);
      if (onError) {
        onError(err);
      } else {
        callback([]);
      }
    }
  );

  return () => off(usersRef);
}

/** Update a user's phone number */
export async function updateUserPhone(uid: string, phoneNumber: string): Promise<boolean> {
  const db = getFirebaseDatabase();
  if (!db) return false;
  try {
    await set(ref(db, `users/${uid}/phoneNumber`), phoneNumber || null);
    return true;
  } catch (err) {
    console.error('Failed to update phone number:', err);
    return false;
  }
}

/** Get a single user profile */
export async function getUserProfile(uid: string): Promise<AppUser | null> {
  const db = getFirebaseDatabase();
  if (!db) return null;
  try {
    const snap = await get(ref(db, `users/${uid}`));
    if (!snap.exists()) return null;
    const user = snap.val() as AppUser;
    return {
      ...user,
      role: normalizeUserRole(user.role, user.isOwner),
    };
  } catch (err) {
    console.error('Failed to fetch user:', err);
    return null;
  }
}
