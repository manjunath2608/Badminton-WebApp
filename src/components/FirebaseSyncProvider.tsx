import { createContext, useContext, ReactNode, useEffect, useMemo, useState } from 'react';
import { useFirebaseSync, SyncStatus, type SyncStoreKey } from '../hooks/useFirebaseSync';
import { useAuth } from './AuthContext';
import { isPublicSpectatorHash } from '../utils/publicRoutes';

const SyncContext = createContext<SyncStatus>('offline');

// eslint-disable-next-line react-refresh/only-export-components
export function useSyncStatus() {
  return useContext(SyncContext);
}

export function FirebaseSyncProvider({ children }: { children: ReactNode }) {
  const { user, appUser, loading, isConfigured } = useAuth();
  const [isPublicSpectatorRoute, setIsPublicSpectatorRoute] = useState(() => (
    typeof window !== 'undefined' && isPublicSpectatorHash(window.location.hash)
  ));
  const shouldUsePublicRead = isConfigured && !loading && !user && isPublicSpectatorRoute;
  const shouldUseAuthenticatedReadOnly = isConfigured && !loading && !!user && (!appUser || appUser.role === 'viewer');
  const scorekeeperWriteKeys = useMemo<SyncStoreKey[]>(() => ['tournaments', 'matches', 'courts', 'scoreHistory'], []);
  const writableKeys = useMemo<SyncStoreKey[] | undefined>(() => (
    appUser?.role === 'scorekeeper' ? scorekeeperWriteKeys : undefined
  ), [appUser?.role, scorekeeperWriteKeys]);
  const childWriteKeys = useMemo<SyncStoreKey[]>(() => {
    if (appUser?.role === 'editor') return ['tournaments'];
    if (appUser?.role === 'scorekeeper') return scorekeeperWriteKeys;
    return [];
  }, [appUser?.role, scorekeeperWriteKeys]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updatePublicRoute = () => {
      setIsPublicSpectatorRoute(isPublicSpectatorHash(window.location.hash));
    };

    updatePublicRoute();
    window.addEventListener('hashchange', updatePublicRoute);
    return () => window.removeEventListener('hashchange', updatePublicRoute);
  }, []);

  const status = useFirebaseSync({
    enabled: !isConfigured || (!loading && (!!user || shouldUsePublicRead)),
    pendingAuth: isConfigured && loading,
    clearOnDisable: isConfigured && !loading && !user && !isPublicSpectatorRoute,
    readOnly: shouldUsePublicRead || shouldUseAuthenticatedReadOnly,
    writableKeys,
    childWriteKeys,
  });

  return (
    <SyncContext.Provider value={status}>
      {children}
    </SyncContext.Provider>
  );
}
