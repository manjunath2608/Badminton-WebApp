import { createContext, useContext, ReactNode } from 'react';
import { useFirebaseSync, SyncStatus } from '../hooks/useFirebaseSync';

const SyncContext = createContext<SyncStatus>('offline');

export function useSyncStatus() {
  return useContext(SyncContext);
}

export function FirebaseSyncProvider({ children }: { children: ReactNode }) {
  const status = useFirebaseSync();

  return (
    <SyncContext.Provider value={status}>
      {children}
    </SyncContext.Provider>
  );
}
