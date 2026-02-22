import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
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
import { ref, get, set } from 'firebase/database';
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
 * First registered user automatically gets 'admin' role.
 */
async function getOrCreateUserProfile(user: User): Promise<AppUser | null> {
  const db = getFirebaseDatabase();
  if (!db) return null;

  const userRef = ref(db, `users/${user.uid}`);
  const snap = await get(userRef);

  if (snap.exists()) {
    // Update last login
    const existing = snap.val() as AppUser;
    const updated: AppUser = {
      ...existing,
      displayName: user.displayName || existing.displayName,
      photoURL: user.photoURL || existing.photoURL,
      email: user.email || existing.email,
      phoneNumber: existing.phoneNumber || null,
      lastLoginAt: new Date().toISOString(),
    };
    await set(userRef, updated).catch(console.error);
    return updated;
  }

  // New user — check if this is the first user (gets admin)
  const usersRef = ref(db, 'users');
  const allUsersSnap = await get(usersRef);
  const isFirstUser = !allUsersSnap.exists() || Object.keys(allUsersSnap.val() || {}).length === 0;

  const newUser: AppUser = {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    phoneNumber: null,
    role: isFirstUser ? 'admin' : 'viewer',
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };

  await set(userRef, newUser).catch(console.error);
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

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);

      if (firebaseUser) {
        try {
          const profile = await getOrCreateUserProfile(firebaseUser);
          setAppUser(profile);
        } catch (err) {
          console.error('Failed to load user profile:', err);
          setAppUser(null);
        }
      } else {
        setAppUser(null);
      }

      setLoading(false);
    });

    return unsub;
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
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      await updateProfile(cred.user, { displayName });
      // Profile will be created by onAuthStateChanged handler
    } catch (err: any) {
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
