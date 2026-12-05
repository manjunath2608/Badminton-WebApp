import { useContext } from 'react';
import { AuthContext } from '../../src/components/AuthContext';

// Only the simulator's Vite server imports this fixture.
const role = new URLSearchParams(location.search).get('role') ?? 'owner';
const organizer = { uid: 'simulator-' + role, displayName: 'Test organizer', role, getIdToken: async () => 'simulator-token' };

export function AuthProvider({ children }) {
  const defaults = useContext(AuthContext);
  return (
    <AuthContext.Provider value={{ ...defaults, user: organizer, appUser: organizer, isConfigured: true, loading: false }}>
      {children}
    </AuthContext.Provider>
  );
}
