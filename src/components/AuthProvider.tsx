import { createContext, useContext, useEffect, useState, useRef, ReactNode } from 'react';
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
import { ref, get, set, onValue, off } from 'firebase/database';
import { getFirebaseAuth, getFirebaseDatabase, isFirebaseConfigured } from '../lib/firebase';
import { AppUser, UserRole } from '../types/auth';

interface AuthContextValue {
  /** Current Firebase user (null when not logged in) */
  user: User | null;
  /** Our enriched user profile with role */
  appUser: AppUser | null;
  /** Auth loading state */
  loading: boolean;
  /** Sign in with Google popup */
  signInWithGoogle: () => Promise<void>;
  /** Sign in with email/password */
  signInWithEmail: (email: string, password: string) => Promise<void>;
  /** Create account with email/password + display name */
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  /** Sign out */
  signOut: () => Promise<void>;
  /** Whether Firebase Auth is configured */
  isConfigured: boolean;
  /** Auth error message */
  error: string | null;
  /** Clear error */
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  appUser: null,
  loading: true,
  signInWithGoogle: async () => {},
  signInWithEmail: async () => {},
  signUpWithEmail: async () => {},
  signOut: async () => {},
  isConfigured: false,
  error: null,
  clearError: () => {},
});

export function useAuth() {
  return useContext(AuthContext);
}

const googleProvider = new GoogleAuthProvider();

/**
 * Fetches or creates a user profile in Firebase RTDB.
 * All new users get 'viewer' role. Admins must be promoted manually
 * (via Firebase Console or by an existing admin through User Management).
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
  } catch (err: any) {
    console.error('[Auth] Failed to read user profile:', err?.code, err?.message);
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
      console.log('[Auth] Created new user profile after read failure');
      return newUser;
    } catch (writeErr: any) {
      console.error('[Auth] Failed to create user profile:', writeErr?.code, writeErr?.message);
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
      lastLoginAt: new Date().toISOString(),
    };
    await set(userRef, updated).catch((err: any) =>
      console.error('[Auth] Failed to update profile:', err?.code, err?.message)
    );
    return updated;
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
  } catch (err: any) {
    console.error('[Auth] Failed to create new user profile:', err?.code, err?.message);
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
  const [user, setUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const configured = isFirebaseConfigured();
  // Ref to store displayName during sign-up (before updateProfile completes)
  const pendingDisplayNameRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    const auth = getFirebaseAuth();
    if (!auth) {
      setLoading(false);
      return;
    }

    let profileUnsub: (() => void) | null = null;

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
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
          setAppUser(profile);
        } catch (err) {
          console.error('Failed to load user profile:', err);
          setAppUser(null);
        }

        // Always subscribe to live profile changes — even if initial load failed,
        // an admin may create/update the profile later (role change, approval, etc.)
        const db = getFirebaseDatabase();
        if (db) {
          const profileRef = ref(db, `users/${firebaseUser.uid}`);
          onValue(profileRef, (snap) => {
            if (snap.exists()) {
              const data = snap.val();
              // Ensure the profile has required fields (guard against partial writes)
              const liveProfile: AppUser = {
                uid: firebaseUser.uid,
                email: data.email ?? firebaseUser.email ?? null,
                displayName: data.displayName ?? firebaseUser.displayName ?? null,
                photoURL: data.photoURL ?? firebaseUser.photoURL ?? null,
                phoneNumber: data.phoneNumber ?? null,
                role: data.role || 'viewer',
                createdAt: data.createdAt || new Date().toISOString(),
                lastLoginAt: data.lastLoginAt || new Date().toISOString(),
              };
              setAppUser(liveProfile);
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
    } catch (err: any) {
      console.error('Google sign-in error:', err?.code, err?.message);
      setError(friendlyAuthError(err?.code || ''));
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err: any) {
      console.error('Email sign-in error:', err?.code, err?.message);
      setError(friendlyAuthError(err?.code || ''));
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
    } catch (err: any) {
      pendingDisplayNameRef.current = undefined; // Clear on error
      console.error('Email sign-up error:', err?.code, err?.message);
      setError(friendlyAuthError(err?.code || ''));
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
    } catch (err: any) {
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
