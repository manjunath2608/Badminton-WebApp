import { ref, get, set, onValue, off } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import { AppUser, UserRole } from '../types/auth';

/**
 * Auth store utilities — manages user profiles in Firebase Realtime Database.
 * Not a Zustand store because auth state lives in AuthProvider (Firebase Auth).
 * This module handles RTDB user profile operations.
 */

/** Fetch all users from Firebase RTDB */
export async function getAllUsers(): Promise<AppUser[]> {
  const db = getFirebaseDatabase();
  if (!db) return [];
  try {
    const snap = await get(ref(db, 'users'));
    if (!snap.exists()) return [];
    const data = snap.val();
    return Object.values(data) as AppUser[];
  } catch (err) {
    console.error('Failed to fetch users:', err);
    return [];
  }
}

/** Update a user's role */
export async function updateUserRole(uid: string, role: UserRole): Promise<boolean> {
  const db = getFirebaseDatabase();
  if (!db) return false;
  try {
    await set(ref(db, `users/${uid}/role`), role);
    return true;
  } catch (err) {
    console.error('Failed to update user role:', err);
    return false;
  }
}

/** Subscribe to real-time user list updates */
export function subscribeToUsers(callback: (users: AppUser[]) => void): () => void {
  const db = getFirebaseDatabase();
  if (!db) return () => {};

  const usersRef = ref(db, 'users');
  onValue(usersRef, (snap) => {
    if (!snap.exists()) {
      callback([]);
      return;
    }
    const data = snap.val();
    callback(Object.values(data) as AppUser[]);
  });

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
    return snap.exists() ? (snap.val() as AppUser) : null;
  } catch (err) {
    console.error('Failed to fetch user:', err);
    return null;
  }
}
