import { createContext, useContext, ReactNode } from 'react';
import { useFirebaseSync, SyncStatus } from '../hooks/useFirebaseSync';
import { useAuth } from './AuthProvider';

const SyncContext = createContext<SyncStatus>('offline');

// eslint-disable-next-line react-refresh/only-export-components
export function useSyncStatus() {
  return useContext(SyncContext);
}

export function FirebaseSyncProvider({ children }: { children: ReactNode }) {
  const { user, loading, isConfigured } = useAuth();
  const status = useFirebaseSync({
    enabled: !isConfigured || (!loading && !!user),
    pendingAuth: isConfigured && loading,
    clearOnDisable: isConfigured && !loading && !user,
  });

  return (
    <SyncContext.Provider value={status}>
      {children}
    </SyncContext.Provider>
  );
}
