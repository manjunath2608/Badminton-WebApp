import { useEffect, useRef, useState } from 'react';
import { ref, onValue, set, off } from 'firebase/database';
import { getFirebaseDatabase, isFirebaseConfigured } from '../lib/firebase';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';

export type SyncStatus = 'disconnected' | 'syncing' | 'synced' | 'offline';

export function useFirebaseSync() {
  const [status, setStatus] = useState<SyncStatus>('disconnected');
  const debounceTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const isRemoteUpdate = useRef(false);
  const initialized = useRef(false);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setStatus('offline');
      return;
    }

    const db = getFirebaseDatabase();
    if (!db) {
      setStatus('offline');
      return;
    }

    // Listen for connection status
    const connectedRef = ref(db, '.info/connected');
    onValue(connectedRef, (snap) => {
      if (snap.val() === true) {
        setStatus('synced');
      } else {
        setStatus('disconnected');
      }
    });

    // Store references for sync
    const stores = [
      { key: 'tournaments', getState: () => useTournamentStore.getState().tournaments, path: 'tournaments' },
      { key: 'pairs', getState: () => usePairStore.getState().pairs, path: 'pairs' },
      { key: 'matches', getState: () => useMatchStore.getState().matches, path: 'matches' },
      { key: 'groups', getState: () => useGroupStore.getState().groups, path: 'groups' },
      { key: 'courts', getState: () => useCourtStore.getState().courts, path: 'courts' },
      { key: 'scoreHistory', getState: () => useScoreHistoryStore.getState().events, path: 'scoreHistory' },
    ];

    // Firebase → Zustand (incoming remote changes)
    const unsubscribers: (() => void)[] = [];

    stores.forEach(({ key, path }) => {
      const dbRef = ref(db, path);
      const handler = onValue(dbRef, (snap) => {
        const data = snap.val();
        if (!data) return;

        isRemoteUpdate.current = true;

        switch (key) {
          case 'tournaments':
            useTournamentStore.setState({ tournaments: data });
            break;
          case 'pairs':
            usePairStore.setState({ pairs: data });
            break;
          case 'matches':
            useMatchStore.setState({ matches: data });
            break;
          case 'groups':
            useGroupStore.setState({ groups: data });
            break;
          case 'courts':
            useCourtStore.setState({ courts: data });
            break;
          case 'scoreHistory':
            useScoreHistoryStore.setState({ events: data });
            break;
        }

        setTimeout(() => { isRemoteUpdate.current = false; }, 50);
      });

      unsubscribers.push(() => off(dbRef));
    });

    // Zustand → Firebase (outgoing local changes)
    const storeUnsubscribers: (() => void)[] = [];

    stores.forEach(({ key, getState, path }) => {
      let storeUnsub: (() => void) | null = null;

      switch (key) {
        case 'tournaments':
          storeUnsub = useTournamentStore.subscribe((state) => {
            if (isRemoteUpdate.current) return;
            debouncedSync(key, path, state.tournaments, db);
          });
          break;
        case 'pairs':
          storeUnsub = usePairStore.subscribe((state) => {
            if (isRemoteUpdate.current) return;
            debouncedSync(key, path, state.pairs, db);
          });
          break;
        case 'matches':
          storeUnsub = useMatchStore.subscribe((state) => {
            if (isRemoteUpdate.current) return;
            debouncedSync(key, path, state.matches, db);
          });
          break;
        case 'groups':
          storeUnsub = useGroupStore.subscribe((state) => {
            if (isRemoteUpdate.current) return;
            debouncedSync(key, path, state.groups, db);
          });
          break;
        case 'courts':
          storeUnsub = useCourtStore.subscribe((state) => {
            if (isRemoteUpdate.current) return;
            debouncedSync(key, path, state.courts, db);
          });
          break;
        case 'scoreHistory':
          storeUnsub = useScoreHistoryStore.subscribe((state) => {
            if (isRemoteUpdate.current) return;
            debouncedSync(key, path, state.events, db);
          });
          break;
      }

      if (storeUnsub) storeUnsubscribers.push(storeUnsub);
    });

    // Initial push: if local data exists and Firebase is empty, push up
    if (!initialized.current) {
      initialized.current = true;
      stores.forEach(({ key, getState, path }) => {
        const localData = getState();
        if (localData && Object.keys(localData).length > 0) {
          const dbRef = ref(db, path);
          onValue(dbRef, (snap) => {
            if (!snap.exists()) {
              set(dbRef, localData).catch(console.error);
            }
          }, { onlyOnce: true });
        }
      });
    }

    function debouncedSync(key: string, path: string, data: any, database: any) {
      if (debounceTimers.current[key]) {
        clearTimeout(debounceTimers.current[key]);
      }
      setStatus('syncing');
      debounceTimers.current[key] = setTimeout(() => {
        const dbRef = ref(database, path);
        set(dbRef, data)
          .then(() => setStatus('synced'))
          .catch((err) => {
            console.error(`Firebase sync error for ${key}:`, err);
            setStatus('disconnected');
          });
      }, 300);
    }

    return () => {
      unsubscribers.forEach(fn => fn());
      storeUnsubscribers.forEach(fn => fn());
      Object.values(debounceTimers.current).forEach(clearTimeout);
    };
  }, []);

  return status;
}
