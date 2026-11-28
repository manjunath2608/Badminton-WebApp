import { useContext } from 'react';
import { AuthContext } from '../../src/components/AuthContext';

// Only the simulator's Vite server imports this fixture.
const owner = { uid: 'simulator-owner', displayName: 'Test organizer', role: 'owner' };

export function AuthProvider({ children }) {
  const defaults = useContext(AuthContext);
  return (
    <AuthContext.Provider value={{ ...defaults, user: owner, appUser: owner, isConfigured: true, loading: false }}>
      {children}
    </AuthContext.Provider>
  );
}
