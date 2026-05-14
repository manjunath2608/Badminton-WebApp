import { useEffect, useRef, useState } from 'react';
import { ref, onValue, set, update } from 'firebase/database';
import type { Database } from 'firebase/database';
import { getFirebaseDatabase, isFirebaseConfigured } from '../lib/firebase';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useAnnouncementStore } from '../stores/announcementStore';
import {
  buildPublicTournamentSnapshots,
  type PublicTournamentSnapshot,
} from '../utils/publicTournamentSnapshot';

export type SyncStatus = 'disconnected' | 'syncing' | 'synced' | 'offline';
export type SyncStoreKey = 'tournaments' | 'pairs' | 'matches' | 'groups' | 'courts' | 'scoreHistory' | 'announcements';

const INITIAL_CONNECTION_GRACE_MS = 8000;
const RECONNECT_GRACE_MS = 3000;

interface FirebaseSyncOptions {
  enabled?: boolean;
  pendingAuth?: boolean;
  clearOnDisable?: boolean;
  readOnly?: boolean;
  writableKeys?: SyncStoreKey[];
  childWriteKeys?: SyncStoreKey[];
  publicTournamentId?: string | null;
  replacePublicSnapshots?: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Firebase Realtime Database rejects writes containing `undefined` values,
 * causing the entire set() call to fail silently (error caught but data lost).
 * This recursively strips undefined values, replacing them with null.
 */
function stripUndefined(obj: unknown): unknown {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripUndefined);

  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = stripUndefined(value);
    }
  }
  return cleaned;
}

/**
 * Firebase Realtime Database converts arrays to objects with numeric keys.
 * e.g. ["a","b"] becomes {"0":"a","1":"b"}
 * This function converts such objects back to arrays.
 */
function firebaseObjToArray(obj: unknown): unknown[] {
  if (Array.isArray(obj)) return obj;
  if (isRecord(obj)) {
    // Check if keys are sequential numeric (0, 1, 2, ...)
    const keys = Object.keys(obj);
    const isArrayLike = keys.length > 0 && keys.every((k, i) => String(i) === k);
    if (isArrayLike) {
      return keys.map(k => obj[k]);
    }
    // Even if keys aren't perfectly sequential, convert object values to array
    return Object.values(obj);
  }
  return [];
}

/**
 * Sanitize match data from Firebase.
 * - Converts score.sets from Firebase object to array
 * - Ensures all expected fields exist with defaults
 */
function sanitizeMatch(match: unknown): unknown {
  if (!isRecord(match)) return match;

  const sanitized: Record<string, unknown> = { ...match };

  // Fix score.sets - Firebase converts arrays to objects
  if (isRecord(sanitized.score)) {
    const score: Record<string, unknown> = { ...sanitized.score };
    if (score.sets && !Array.isArray(score.sets)) {
      score.sets = firebaseObjToArray(score.sets);
    }
    const scoreSets = Array.isArray(score.sets) ? score.sets : [];
    // Ensure each set has the right shape
    score.sets = scoreSets.map((setValue: unknown) => {
      const setScore = isRecord(setValue) ? setValue : {};
      return {
        pair1Points: typeof setScore.pair1Points === 'number' ? setScore.pair1Points : 0,
        pair2Points: typeof setScore.pair2Points === 'number' ? setScore.pair2Points : 0,
        isComplete: typeof setScore.isComplete === 'boolean' ? setScore.isComplete : false,
        ...(typeof setScore.winnerId === 'string' ? { winnerId: setScore.winnerId } : {}),
      };
    });
    // Ensure numeric fields
    score.setsWonByPair1 = typeof score.setsWonByPair1 === 'number' ? score.setsWonByPair1 : 0;
    score.setsWonByPair2 = typeof score.setsWonByPair2 === 'number' ? score.setsWonByPair2 : 0;
    score.totalPointsPair1 = typeof score.totalPointsPair1 === 'number' ? score.totalPointsPair1 : 0;
    score.totalPointsPair2 = typeof score.totalPointsPair2 === 'number' ? score.totalPointsPair2 : 0;
    score.isComplete = typeof score.isComplete === 'boolean' ? score.isComplete : false;
    sanitized.score = score;
  }

  return sanitized;
}

/**
 * Sanitize group data from Firebase.
 * - Converts pairIds and matchIds from Firebase objects to arrays
 */
function sanitizeGroup(group: unknown): unknown {
  if (!isRecord(group)) return group;

  const sanitized: Record<string, unknown> = { ...group };

  if (sanitized.pairIds && !Array.isArray(sanitized.pairIds)) {
    sanitized.pairIds = firebaseObjToArray(sanitized.pairIds);
  }
  if (!sanitized.pairIds) {
    sanitized.pairIds = [];
  }

  if (sanitized.matchIds && !Array.isArray(sanitized.matchIds)) {
    sanitized.matchIds = firebaseObjToArray(sanitized.matchIds);
  }
  if (!sanitized.matchIds) {
    sanitized.matchIds = [];
  }

  return sanitized;
}

/**
 * Sanitize tournament data from Firebase.
 * - Converts knockoutBracket.slots from Firebase object to array
 */
function sanitizeTournament(tournament: unknown): unknown {
  if (!isRecord(tournament)) return tournament;

  const sanitized: Record<string, unknown> = { ...tournament };

  if (isRecord(sanitized.knockoutBracket)) {
    const knockoutBracket: Record<string, unknown> = { ...sanitized.knockoutBracket };
    if (knockoutBracket.slots && !Array.isArray(knockoutBracket.slots)) {
      knockoutBracket.slots = firebaseObjToArray(knockoutBracket.slots);
    }
    if (!Array.isArray(knockoutBracket.slots)) {
      knockoutBracket.slots = [];
    }
    sanitized.knockoutBracket = knockoutBracket;
  }

  // v7.0.0 Tourny Style: Firebase converts arrays to objects; restore them
  if (sanitized.tournyStyleCategories && !Array.isArray(sanitized.tournyStyleCategories)) {
    sanitized.tournyStyleCategories = firebaseObjToArray(sanitized.tournyStyleCategories);
  }
  if (sanitized.childTournamentIds && !Array.isArray(sanitized.childTournamentIds)) {
    sanitized.childTournamentIds = firebaseObjToArray(sanitized.childTournamentIds);
  }

  return sanitized;
}

/**
 * Sanitize a Record<string, T> from Firebase, applying a per-item sanitizer.
 * Also handles Firebase returning null for empty collections.
 */
function sanitizeRecord<T = unknown>(data: unknown, itemSanitizer?: (item: unknown) => T): Record<string, T> {
  if (!isRecord(data)) return {};

  const result: Record<string, T> = {};
  for (const [key, value] of Object.entries(data)) {
    result[key] = itemSanitizer ? itemSanitizer(value) : (value as T);
  }
  return result;
}

function resetSyncedStores() {
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  usePairStore.setState({ pairs: {} });
  useMatchStore.setState({ matches: {} });
  useGroupStore.setState({ groups: {} });
  useCourtStore.setState({ courts: {} });
  useScoreHistoryStore.setState({ events: {} });
  useAnnouncementStore.setState({ announcements: {} });
}

function applyPublicTournamentSnapshot(data: unknown) {
  const snapshot = isRecord(data) ? data as Partial<PublicTournamentSnapshot> : {};

  useTournamentStore.setState({
    tournaments: sanitizeRecord(snapshot.tournaments, sanitizeTournament) as ReturnType<typeof useTournamentStore.getState>['tournaments'],
  });
  usePairStore.setState({
    pairs: sanitizeRecord(snapshot.pairs) as ReturnType<typeof usePairStore.getState>['pairs'],
  });
  useMatchStore.setState({
    matches: sanitizeRecord(snapshot.matches, sanitizeMatch) as ReturnType<typeof useMatchStore.getState>['matches'],
  });
  useGroupStore.setState({
    groups: sanitizeRecord(snapshot.groups, sanitizeGroup) as ReturnType<typeof useGroupStore.getState>['groups'],
  });
  useCourtStore.setState({
    courts: sanitizeRecord(snapshot.courts) as ReturnType<typeof useCourtStore.getState>['courts'],
  });
  useAnnouncementStore.setState({
    announcements: sanitizeRecord(snapshot.announcements) as ReturnType<typeof useAnnouncementStore.getState>['announcements'],
  });
  useScoreHistoryStore.setState({ events: {} });
}

export function useFirebaseSync({
  enabled = true,
  pendingAuth = false,
  clearOnDisable = false,
  readOnly = false,
  writableKeys,
  childWriteKeys = [],
  publicTournamentId = null,
  replacePublicSnapshots = false,
}: FirebaseSyncOptions = {}) {
  const [status, setStatus] = useState<SyncStatus>('disconnected');
  const debounceTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendingChildWrites = useRef<Record<string, unknown>>({});
  const isRemoteUpdate = useRef(false);
  const initialized = useRef(false);
  const queueStatusUpdate = (next: SyncStatus) => {
    queueMicrotask(() => {
      setStatus((current) => current === next ? current : next);
    });
  };

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      queueStatusUpdate('offline');
      return;
    }

    if (!enabled) {
      Object.values(debounceTimers.current).forEach(clearTimeout);
      debounceTimers.current = {};
      pendingChildWrites.current = {};
      isRemoteUpdate.current = false;

      if (clearOnDisable) {
        initialized.current = false;
        resetSyncedStores();
        queueStatusUpdate('disconnected');
      } else if (pendingAuth) {
        queueStatusUpdate('syncing');
      } else {
        queueStatusUpdate('disconnected');
      }
      return;
    }

    const db = getFirebaseDatabase();
    if (!db) {
      queueStatusUpdate('offline');
      return;
    }

    queueStatusUpdate('syncing');

    if (publicTournamentId) {
      resetSyncedStores();

      let isConnected = false;
      let hasConnected = false;
      let publicSnapshotLoaded = false;
      let disconnectTimer: ReturnType<typeof setTimeout> | null = null;

      const clearDisconnectTimer = () => {
        if (disconnectTimer) {
          clearTimeout(disconnectTimer);
          disconnectTimer = null;
        }
      };

      const waitForConnectionBeforeDisconnecting = () => {
        clearDisconnectTimer();
        setStatus('syncing');
        disconnectTimer = setTimeout(() => {
          if (!isConnected) setStatus('disconnected');
        }, hasConnected ? RECONNECT_GRACE_MS : INITIAL_CONNECTION_GRACE_MS);
      };

      const syncPublicStatus = () => {
        if (!isConnected) {
          waitForConnectionBeforeDisconnecting();
          return;
        }
        clearDisconnectTimer();
        setStatus(publicSnapshotLoaded ? 'synced' : 'syncing');
      };

      const connectedRef = ref(db, '.info/connected');
      const unsubscribeConnection = onValue(
        connectedRef,
        (snap) => {
          isConnected = snap.val() === true;
          if (isConnected) hasConnected = true;
          syncPublicStatus();
        },
        (err) => {
          console.error('Firebase connection status listener error:', err);
          clearDisconnectTimer();
          setStatus('disconnected');
        }
      );

      const publicSnapshotRef = ref(db, `publicTournaments/${publicTournamentId}`);
      const unsubscribePublicSnapshot = onValue(
        publicSnapshotRef,
        (snap) => {
          isRemoteUpdate.current = true;

          try {
            applyPublicTournamentSnapshot(snap.val());
          } catch (err) {
            console.error(`Error processing public Firebase data for ${publicTournamentId}:`, err);
          }

          publicSnapshotLoaded = true;
          syncPublicStatus();
          setTimeout(() => { isRemoteUpdate.current = false; }, 50);
        },
        (err) => {
          console.error(`Firebase public listener error for ${publicTournamentId}:`, err);
          clearDisconnectTimer();
          setStatus('disconnected');
        }
      );

      return () => {
        clearDisconnectTimer();
        unsubscribeConnection();
        unsubscribePublicSnapshot();
        Object.values(debounceTimers.current).forEach(clearTimeout);
      };
    }

    const stores = [
      {
        key: 'tournaments',
        getState: () => useTournamentStore.getState().tournaments,
        path: 'tournaments',
        applyRemote: (data: unknown) => useTournamentStore.setState({ tournaments: sanitizeRecord(data, sanitizeTournament) as ReturnType<typeof useTournamentStore.getState>['tournaments'] }),
      },
      {
        key: 'pairs',
        getState: () => usePairStore.getState().pairs,
        path: 'pairs',
        applyRemote: (data: unknown) => usePairStore.setState({ pairs: sanitizeRecord(data) as ReturnType<typeof usePairStore.getState>['pairs'] }),
      },
      {
        key: 'matches',
        getState: () => useMatchStore.getState().matches,
        path: 'matches',
        applyRemote: (data: unknown) => useMatchStore.setState({ matches: sanitizeRecord(data, sanitizeMatch) as ReturnType<typeof useMatchStore.getState>['matches'] }),
      },
      {
        key: 'groups',
        getState: () => useGroupStore.getState().groups,
        path: 'groups',
        applyRemote: (data: unknown) => useGroupStore.setState({ groups: sanitizeRecord(data, sanitizeGroup) as ReturnType<typeof useGroupStore.getState>['groups'] }),
      },
      {
        key: 'courts',
        getState: () => useCourtStore.getState().courts,
        path: 'courts',
        applyRemote: (data: unknown) => useCourtStore.setState({ courts: sanitizeRecord(data) as ReturnType<typeof useCourtStore.getState>['courts'] }),
      },
      {
        key: 'scoreHistory',
        getState: () => useScoreHistoryStore.getState().events,
        path: 'scoreHistory',
        applyRemote: (data: unknown) => useScoreHistoryStore.setState({ events: sanitizeRecord(data) as ReturnType<typeof useScoreHistoryStore.getState>['events'] }),
      },
      {
        key: 'announcements',
        getState: () => useAnnouncementStore.getState().announcements,
        path: 'announcements',
        applyRemote: (data: unknown) => useAnnouncementStore.setState({ announcements: sanitizeRecord(data) as ReturnType<typeof useAnnouncementStore.getState>['announcements'] }),
      },
    ] satisfies Array<{
      key: SyncStoreKey;
      getState: () => Record<string, unknown>;
      path: string;
      applyRemote: (data: unknown) => void;
    }>;

    const initialLoads = new Set<string>();
    let isConnected = false;
    let hasConnected = false;
    let hasPublishedAfterInitialLoad = false;
    let disconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const clearDisconnectTimer = () => {
      if (disconnectTimer) {
        clearTimeout(disconnectTimer);
        disconnectTimer = null;
      }
    };

    const waitForConnectionBeforeDisconnecting = () => {
      clearDisconnectTimer();
      setStatus('syncing');
      disconnectTimer = setTimeout(() => {
        if (!isConnected) setStatus('disconnected');
      }, hasConnected ? RECONNECT_GRACE_MS : INITIAL_CONNECTION_GRACE_MS);
    };

    const syncStatusFromProgress = () => {
      if (!isConnected) {
        waitForConnectionBeforeDisconnecting();
        return;
      }
      clearDisconnectTimer();
      setStatus(initialLoads.size === stores.length ? 'synced' : 'syncing');
    };

    // Listen for connection status
    const connectedRef = ref(db, '.info/connected');
    const unsubscribeConnection = onValue(
      connectedRef,
      (snap) => {
        isConnected = snap.val() === true;
        if (isConnected) hasConnected = true;
        syncStatusFromProgress();
      },
      (err) => {
        console.error('Firebase connection status listener error:', err);
        clearDisconnectTimer();
        setStatus('disconnected');
      }
    );

    // Firebase → Zustand (incoming remote changes)
    const unsubscribers: Array<() => void> = [unsubscribeConnection];

    stores.forEach(({ key, path, applyRemote }) => {
      const dbRef = ref(db, path);
      const unsubscribe = onValue(
        dbRef,
        (snap) => {
          isRemoteUpdate.current = true;

          try {
            applyRemote(snap.val());
          } catch (err) {
            console.error(`Error processing Firebase data for ${key}:`, err);
          }

          initialLoads.add(key);
          syncStatusFromProgress();

          if (!readOnly && initialLoads.size === stores.length && !hasPublishedAfterInitialLoad) {
            hasPublishedAfterInitialLoad = true;
            debouncedPublicSnapshotSync(db);
          }

          setTimeout(() => { isRemoteUpdate.current = false; }, 50);
        },
        (err) => {
          console.error(`Firebase listener error for ${key}:`, err);
          clearDisconnectTimer();
          setStatus('disconnected');
        }
      );

      unsubscribers.push(unsubscribe);
    });

    const storeUnsubscribers: (() => void)[] = [];

    if (!readOnly) {
      const canWriteStore = (key: SyncStoreKey) => !writableKeys || writableKeys.includes(key);

      // Zustand → Firebase (outgoing local changes)
      stores.forEach(({ key, path }) => {
        if (!canWriteStore(key)) return;
        let storeUnsub: (() => void) | null = null;

        switch (key) {
          case 'tournaments':
            storeUnsub = useTournamentStore.subscribe((state) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.tournaments, db);
              debouncedPublicSnapshotSync(db);
            });
            break;
          case 'pairs':
            storeUnsub = usePairStore.subscribe((state) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.pairs, db);
              debouncedPublicSnapshotSync(db);
            });
            break;
          case 'matches':
            storeUnsub = useMatchStore.subscribe((state) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.matches, db);
              debouncedPublicSnapshotSync(db);
            });
            break;
          case 'groups':
            storeUnsub = useGroupStore.subscribe((state) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.groups, db);
              debouncedPublicSnapshotSync(db);
            });
            break;
          case 'courts':
            storeUnsub = useCourtStore.subscribe((state) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.courts, db);
              debouncedPublicSnapshotSync(db);
            });
            break;
          case 'scoreHistory':
            storeUnsub = useScoreHistoryStore.subscribe((state) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.events, db);
            });
            break;
          case 'announcements':
            storeUnsub = useAnnouncementStore.subscribe((state) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.announcements, db);
              debouncedPublicSnapshotSync(db);
            });
            break;
        }

        if (storeUnsub) storeUnsubscribers.push(storeUnsub);
      });

      // Initial push: if local data exists and Firebase is empty, push up
      if (!initialized.current) {
        initialized.current = true;
        stores.forEach(({ key: _key, getState, path }) => {
          if (!canWriteStore(_key)) return;
          const localData = getState();
          if (localData && Object.keys(localData).length > 0) {
            const dbRef = ref(db, path);
            onValue(dbRef, (snap) => {
              if (!snap.exists()) {
                writeSyncData(_key, path, localData, db).catch(console.error);
              }
            }, { onlyOnce: true });
          }
        });
      }
    }

    function debouncedSync(key: string, path: string, data: unknown, database: Database) {
      if (childWriteKeys.includes(key as SyncStoreKey) && isRecord(data)) {
        debouncedChildPatchSync(key as SyncStoreKey, path, data, database);
        return;
      }

      if (debounceTimers.current[key]) {
        clearTimeout(debounceTimers.current[key]);
      }
      setStatus('syncing');
      debounceTimers.current[key] = setTimeout(() => {
        writeSyncData(key as SyncStoreKey, path, data, database)
          .then(() => setStatus('synced'))
          .catch((err) => {
            console.error(`Firebase sync error for ${key}:`, err);
            clearDisconnectTimer();
            setStatus('disconnected');
          });
      }, 300);
    }

    function debouncedChildPatchSync(key: SyncStoreKey, path: string, data: Record<string, unknown>, database: Database) {
      Object.entries(data).forEach(([childId, childValue]) => {
        pendingChildWrites.current[`${path}/${childId}`] = stripUndefined(childValue);
      });

      if (debounceTimers.current.__childBatch) {
        clearTimeout(debounceTimers.current.__childBatch);
      }

      setStatus('syncing');
      debounceTimers.current.__childBatch = setTimeout(() => {
        const updates = pendingChildWrites.current;
        pendingChildWrites.current = {};

        update(ref(database), updates)
          .then(() => setStatus('synced'))
          .catch((err) => {
            console.error(`Firebase atomic child sync error for ${key}:`, err);
            clearDisconnectTimer();
            setStatus('disconnected');
          });
      }, 300);
    }

    function debouncedPublicSnapshotSync(database: Database) {
      if (debounceTimers.current.publicTournaments) {
        clearTimeout(debounceTimers.current.publicTournaments);
      }
      setStatus('syncing');
      debounceTimers.current.publicTournaments = setTimeout(() => {
        writePublicSnapshots(database)
          .then(() => setStatus('synced'))
          .catch((err) => {
            console.error('Firebase public snapshot sync error:', err);
            clearDisconnectTimer();
            setStatus('disconnected');
          });
      }, 300);
    }

    function writeSyncData(key: SyncStoreKey, path: string, data: unknown, database: Database) {
      if (childWriteKeys.includes(key) && isRecord(data)) {
        const writes = Object.entries(data).map(([childId, childValue]) => {
          const dbRef = ref(database, `${path}/${childId}`);
          return set(dbRef, stripUndefined(childValue));
        });
        return Promise.all(writes).then(() => undefined);
      }

      const dbRef = ref(database, path);
      return set(dbRef, stripUndefined(data));
    }

    function writePublicSnapshots(database: Database) {
      const snapshots = buildPublicTournamentSnapshots(
        useTournamentStore.getState().tournaments,
        usePairStore.getState().pairs,
        useMatchStore.getState().matches,
        useGroupStore.getState().groups,
        useCourtStore.getState().courts,
        useAnnouncementStore.getState().announcements
      );

      if (replacePublicSnapshots) {
        return set(ref(database, 'publicTournaments'), stripUndefined(snapshots));
      }

      const writes = Object.entries(snapshots).map(([tournamentId, snapshot]) => (
        set(ref(database, `publicTournaments/${tournamentId}`), stripUndefined(snapshot))
      ));
      return Promise.all(writes).then(() => undefined);
    }

    return () => {
      clearDisconnectTimer();
      unsubscribers.forEach(fn => fn());
      storeUnsubscribers.forEach(fn => fn());
      Object.values(debounceTimers.current).forEach(clearTimeout);
      pendingChildWrites.current = {};
    };
  }, [enabled, pendingAuth, clearOnDisable, readOnly, writableKeys, childWriteKeys, publicTournamentId, replacePublicSnapshots]);

  return status;
}
