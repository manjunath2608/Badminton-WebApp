import { createContext, useContext, ReactNode, useEffect, useMemo, useState } from 'react';
import { useFirebaseSync, SyncStatus, type SyncStoreKey } from '../hooks/useFirebaseSync';
import { useAuth } from './AuthContext';
import { getPublicSpectatorTournamentId } from '../utils/publicRoutes';

const SyncContext = createContext<SyncStatus>('offline');

// eslint-disable-next-line react-refresh/only-export-components
export function useSyncStatus() {
  return useContext(SyncContext);
}

export function FirebaseSyncProvider({ children }: { children: ReactNode }) {
  const { user, appUser, loading, isConfigured } = useAuth();
  const [publicTournamentId, setPublicTournamentId] = useState<string | null>(() => (
    typeof window !== 'undefined' ? getPublicSpectatorTournamentId(window.location.hash) : null
  ));
  const isPublicSpectatorRoute = !!publicTournamentId;
  const shouldUsePublicRead = isConfigured && !loading && !user && isPublicSpectatorRoute;
  const shouldUseAuthenticatedReadOnly = isConfigured && !loading && !!user && (!appUser || appUser.role === 'viewer');
  const canReplacePublicSnapshots = appUser?.role === 'owner' || appUser?.role === 'admin';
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
      setPublicTournamentId(getPublicSpectatorTournamentId(window.location.hash));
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
    publicTournamentId: shouldUsePublicRead ? publicTournamentId : null,
    replacePublicSnapshots: canReplacePublicSnapshots,
  });

  return (
    <SyncContext.Provider value={status}>
      {children}
    </SyncContext.Provider>
  );
}
