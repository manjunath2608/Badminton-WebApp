import { createContext, useContext, ReactNode, useEffect, useMemo, useState } from 'react';
import { useFirebaseSync, SyncStatus, type SyncStoreKey } from '../hooks/useFirebaseSync';
import { useAuth } from './AuthContext';
import { getPublicSpectatorTournamentId } from '../utils/publicRoutes';
import { useSignedInPublicPartners } from '../hooks/useSignedInPublicPartners';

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
  const allWriteKeys = useMemo<SyncStoreKey[]>(() => ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'], []);
  const editorWriteKeys = useMemo<SyncStoreKey[]>(() => ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory'], []);
  const scorekeeperWriteKeys = useMemo<SyncStoreKey[]>(() => ['tournaments', 'matches', 'courts', 'scoreHistory'], []);
  const writableKeys = useMemo<SyncStoreKey[] | undefined>(() => (
    appUser?.role === 'editor' ? editorWriteKeys
      : appUser?.role === 'scorekeeper' ? scorekeeperWriteKeys
        : undefined
  ), [appUser?.role, editorWriteKeys, scorekeeperWriteKeys]);
  const childWriteKeys = useMemo<SyncStoreKey[]>(() => {
    if (appUser?.role === 'owner' || appUser?.role === 'admin') return allWriteKeys;
    if (appUser?.role === 'editor') return editorWriteKeys;
    if (appUser?.role === 'scorekeeper') return scorekeeperWriteKeys;
    return [];
  }, [appUser?.role, allWriteKeys, editorWriteKeys, scorekeeperWriteKeys]);
  const childDeleteKeys = useMemo<SyncStoreKey[] | undefined>(() => {
    if (appUser?.role === 'owner' || appUser?.role === 'admin') return allWriteKeys;
    if (appUser?.role === 'editor') return ['pairs', 'matches', 'groups', 'courts', 'scoreHistory'];
    if (appUser?.role === 'scorekeeper') return [];
    return undefined;
  }, [appUser?.role, allWriteKeys]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updatePublicRoute = () => {
      setPublicTournamentId(getPublicSpectatorTournamentId(window.location.hash));
    };

    updatePublicRoute();
    window.addEventListener('hashchange', updatePublicRoute);
    return () => window.removeEventListener('hashchange', updatePublicRoute);
  }, []);

  // Signed-in sessions skip the public snapshot sync, so load the public partner list separately.
  useSignedInPublicPartners(isConfigured && !loading && !!user && isPublicSpectatorRoute, publicTournamentId);

  const status = useFirebaseSync({
    enabled: !isConfigured || (!loading && (!!user || shouldUsePublicRead)),
    pendingAuth: isConfigured && loading,
    clearOnDisable: isConfigured && !loading && !user && !isPublicSpectatorRoute,
    readOnly: shouldUsePublicRead || shouldUseAuthenticatedReadOnly,
    writableKeys,
    childWriteKeys,
    childDeleteKeys,
    publicTournamentId: shouldUsePublicRead ? publicTournamentId : null,
    replacePublicSnapshots: canReplacePublicSnapshots,
  });

  return (
    <SyncContext.Provider value={status}>
      {children}
    </SyncContext.Provider>
  );
}
