import { createContext, useContext } from 'react';
import { User } from 'firebase/auth';
import { AppUser } from '../types/auth';

export interface AuthContextValue {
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

export const AuthContext = createContext<AuthContextValue>({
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
