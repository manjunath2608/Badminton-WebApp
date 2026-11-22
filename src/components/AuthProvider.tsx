import { useEffect, useState, useRef, ReactNode } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  GoogleAuthProvider,
  updateProfile,
} from 'firebase/auth';
import { ref, get, set, update, onValue, off } from 'firebase/database';
import { AuthContext } from './AuthContext';
import { getFirebaseAuth, getFirebaseDatabase, isFirebaseConfigured } from '../lib/firebase';
import { AppUser, normalizeUserRole } from '../types/auth';

const googleProvider = new GoogleAuthProvider();

function firebaseErrorDetails(err: unknown): { code?: string; message?: string } {
  return err && typeof err === 'object' ? err as { code?: string; message?: string } : {};
}

async function bootstrapOwnerRole(uid: string, profile: AppUser): Promise<AppUser> {
  const db = getFirebaseDatabase();
  if (!db) return profile;
  const normalizedRole = normalizeUserRole(profile.role, profile.isOwner);

  if (normalizedRole === 'owner') {
    try {
      // Normalize legacy literal owner profiles into the rules-compatible shape.
      await update(ref(db, `users/${uid}`), { role: 'admin', isOwner: true });
      return { ...profile, role: 'owner', isOwner: true };
    } catch (err) {
      console.error('[Auth] Failed to normalize owner role:', err);
      return { ...profile, role: 'owner', isOwner: true };
    }
  }

  if (profile.role !== 'admin') return profile;

  try {
    const usersSnap = await get(ref(db, 'users'));
    if (!usersSnap.exists()) return profile;

    const users = Object.values(usersSnap.val() as Record<string, Partial<AppUser>>);
    const ownerExists = users.some((candidate) => normalizeUserRole(candidate.role, candidate.isOwner) === 'owner');
    if (ownerExists && !profile.isOwner) return profile;

    // Keep the stored role as admin for existing Firebase rules, and use isOwner for the app role.
    await update(ref(db, `users/${uid}`), { role: 'admin', isOwner: true });
    return { ...profile, role: 'owner', isOwner: true };
  } catch (err) {
    console.error('[Auth] Failed to bootstrap owner role:', err);
    return profile;
  }
}

/**
 * Fetches or creates a user profile in Firebase RTDB.
 * All new users get 'viewer' role. Admins must be promoted manually
 * (via Firebase Console or by an owner through User Management).
 *
 * @param pendingDisplayName - Optional override for displayName.
 *   Needed during email sign-up because onAuthStateChanged fires
 *   before updateProfile completes, so user.displayName is still null.
 */
async function getOrCreateUserProfile(user: User, pendingDisplayName?: string): Promise<AppUser | null> {
  const db = getFirebaseDatabase();
  if (!db) {
    console.warn('[Auth] Firebase database not available — cannot load profile');
    return null;
  }

  // Use pending name if the Auth user object hasn't been updated yet
  const resolvedName = user.displayName || pendingDisplayName || null;

  // Firebase set() throws if ANY property is undefined — always coerce to null
  const safeEmail = user.email ?? null;
  const safePhoto = user.photoURL ?? null;

  const userRef = ref(db, `users/${user.uid}`);

  let snap;
  try {
    snap = await get(userRef);
  } catch (err: unknown) {
    const details = firebaseErrorDetails(err);
    console.error('[Auth] Failed to read user profile:', details.code, details.message);
    // If read fails (permissions, network), try to create profile directly
    const newUser: AppUser = {
      uid: user.uid,
      email: safeEmail,
      displayName: resolvedName,
      photoURL: safePhoto,
      phoneNumber: null,
      role: 'viewer',
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    try {
      await set(userRef, newUser);
      return newUser;
    } catch (writeErr: unknown) {
      const details = firebaseErrorDetails(writeErr);
      console.error('[Auth] Failed to create user profile:', details.code, details.message);
      return null;
    }
  }

  if (snap.exists()) {
    // Update last login
    const existing = snap.val() as AppUser;
    const updated: AppUser = {
      ...existing,
      displayName: resolvedName || existing.displayName || null,
      photoURL: safePhoto || existing.photoURL || null,
      email: safeEmail || existing.email || null,
      phoneNumber: existing.phoneNumber ?? null,
      role: normalizeUserRole(existing.role, existing.isOwner),
      isOwner: existing.isOwner === true || existing.role === 'owner',
      lastLoginAt: new Date().toISOString(),
    };
    await update(userRef, {
      displayName: updated.displayName,
      photoURL: updated.photoURL,
      email: updated.email,
      phoneNumber: updated.phoneNumber,
      lastLoginAt: updated.lastLoginAt,
    }).catch((err: unknown) => {
      const details = firebaseErrorDetails(err);
      console.error('[Auth] Failed to update profile:', details.code, details.message);
    });
    return bootstrapOwnerRole(user.uid, updated);
  }

  // New user — always gets viewer role
  const newUser: AppUser = {
    uid: user.uid,
    email: safeEmail,
    displayName: resolvedName,
    photoURL: safePhoto,
    phoneNumber: null,
    role: 'viewer',
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };

  try {
    await set(userRef, newUser);
  } catch (err: unknown) {
    const details = firebaseErrorDetails(err);
    console.error('[Auth] Failed to create new user profile:', details.code, details.message);
    return null;
  }
  return newUser;
}

function friendlyAuthError(code: string): string {
  switch (code) {
    case 'auth/invalid-email': return 'Invalid email address';
    case 'auth/user-disabled': return 'This account has been disabled';
    case 'auth/user-not-found': return 'No account found with this email';
    case 'auth/wrong-password': return 'Incorrect password';
    case 'auth/invalid-credential': return 'Invalid email or password';
    case 'auth/email-already-in-use': return 'An account with this email already exists';
    case 'auth/weak-password': return 'Password should be at least 6 characters';
    case 'auth/too-many-requests': return 'Too many attempts. Please try again later';
    case 'auth/popup-closed-by-user': return 'Sign-in popup was closed';
    case 'auth/popup-blocked': return 'Sign-in popup was blocked by your browser';
    case 'auth/network-request-failed': return 'Network error. Check your connection';
    case 'auth/operation-not-allowed': return 'This sign-in method is not enabled. Please enable it in Firebase Console → Authentication → Sign-in method';
    case 'auth/admin-restricted-operation': return 'This sign-in method is not enabled. Please enable it in Firebase Console → Authentication → Sign-in method';
    case 'auth/configuration-not-found': return 'Firebase Auth not configured. Enable Authentication in Firebase Console';
    case 'auth/internal-error': return 'Firebase Auth internal error. Make sure Authentication is enabled in Firebase Console';
    default: return `Sign-in failed (${code || 'unknown'}). Please try again`;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = isFirebaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(() => configured);
  const [error, setError] = useState<string | null>(null);
  // Ref to store displayName during sign-up (before updateProfile completes)
  const pendingDisplayNameRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!configured) {
      return;
    }

    const auth = getFirebaseAuth();
    if (!auth) {
      queueMicrotask(() => setLoading(false));
      return;
    }

    let profileUnsub: (() => void) | null = null;

    let generation = 0;
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      const current = ++generation;
      // The landing route needs the new account's role on interactive sign-in too.
      setLoading(!!firebaseUser);
      setAppUser(null);
      // Clean up previous profile listener
      if (profileUnsub) {
        profileUnsub();
        profileUnsub = null;
      }

      setUser(firebaseUser);

      if (firebaseUser) {
        // Pass pending displayName from sign-up (avoids race condition with updateProfile)
        const pendingName = pendingDisplayNameRef.current;
        pendingDisplayNameRef.current = undefined; // consume it once

        try {
          const profile = await getOrCreateUserProfile(firebaseUser, pendingName);
          if (current !== generation) return;
          setAppUser(profile);
        } catch (err) {
          if (current !== generation) return;
          console.error('Failed to load user profile:', err);
          setAppUser(null);
        }

        // Always subscribe to live profile changes — even if initial load failed,
        // an admin may create/update the profile later (role change, approval, etc.)
        const db = getFirebaseDatabase();
        if (db) {
          const profileRef = ref(db, `users/${firebaseUser.uid}`);
          onValue(profileRef, (snap) => {
            if (current !== generation) return;
            if (snap.exists()) {
              const data = snap.val();
              // Ensure the profile has required fields (guard against partial writes)
              const liveProfile: AppUser = {
                uid: firebaseUser.uid,
                email: data.email ?? firebaseUser.email ?? null,
                displayName: data.displayName ?? firebaseUser.displayName ?? null,
                photoURL: data.photoURL ?? firebaseUser.photoURL ?? null,
                phoneNumber: data.phoneNumber ?? null,
                role: normalizeUserRole(data.role, data.isOwner),
                isOwner: data.isOwner === true || data.role === 'owner',
                createdAt: data.createdAt || new Date().toISOString(),
                lastLoginAt: data.lastLoginAt || new Date().toISOString(),
              };
              setAppUser(liveProfile);
            } else {
              setAppUser(null);
            }
          });
          profileUnsub = () => off(profileRef);
        }
      } else {
        setAppUser(null);
      }

      setLoading(false);
    });

    return () => {
      generation++;
      unsub();
      if (profileUnsub) profileUnsub();
    };
  }, [configured]);

  const signInWithGoogle = async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const details = firebaseErrorDetails(err);
      console.error('Google sign-in error:', details.code, details.message);
      setError(friendlyAuthError(details.code || ''));
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err: unknown) {
      const details = firebaseErrorDetails(err);
      console.error('Email sign-in error:', details.code, details.message);
      setError(friendlyAuthError(details.code || ''));
    }
  };

  const signUpWithEmail = async (email: string, password: string, displayName: string) => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setError(null);
    try {
      // Store displayName before creating user so onAuthStateChanged can use it
      // (onAuthStateChanged fires before updateProfile completes)
      pendingDisplayNameRef.current = displayName;
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName });

      // Also patch the RTDB profile in case onAuthStateChanged already ran with null name
      const db = getFirebaseDatabase();
      if (db) {
        const profileRef = ref(db, `users/${cred.user.uid}/displayName`);
        await set(profileRef, displayName).catch(console.error);
      }
    } catch (err: unknown) {
      pendingDisplayNameRef.current = undefined; // Clear on error
      const details = firebaseErrorDetails(err);
      console.error('Email sign-up error:', details.code, details.message);
      setError(friendlyAuthError(details.code || ''));
    }
  };

  const handleSignOut = async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setError(null);
    try {
      await firebaseSignOut(auth);
      setAppUser(null);
      // Clear persisted tournament data from localStorage on logout
      // so a subsequent user on the same device doesn't see private data
      const keysToRemove = Object.keys(localStorage).filter(
        (k) => k.startsWith('badminton-')
      );
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch {
      setError('Sign out failed. Please try again.');
    }
  };

  const clearError = () => setError(null);

  return (
    <AuthContext.Provider
      value={{
        user,
        appUser,
        loading,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        signOut: handleSignOut,
        isConfigured: configured,
        error,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
