import { createContext, useContext, ReactNode, useEffect, useMemo, useState } from 'react';
import { deriveSyncAccess } from '../utils/syncAccess';
import { useFirebaseSync, SyncStatus } from '../hooks/useFirebaseSync';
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
  const access = useMemo(() => deriveSyncAccess(appUser?.role), [appUser?.role]);
  const shouldUseAuthenticatedReadOnly = isConfigured && !loading && !!user && access.readOnly;
  const { writableKeys, childWriteKeys, childDeleteKeys, canReplacePublicSnapshots } = access;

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
