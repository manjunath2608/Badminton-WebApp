import { useEffect, useRef, useState } from 'react';
import { ref, onValue, update } from 'firebase/database';
import type { Database } from 'firebase/database';
import { getFirebaseAuth, getFirebaseDatabase, isFirebaseConfigured } from '../lib/firebase';
import { useToastStore } from '../stores/toastStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useAnnouncementStore } from '../stores/announcementStore';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useSeekingPartnersStore } from '../stores/seekingPartnersStore';
import {
  preserveUnknownSeekingPartners,
  sanitizePublicSeekingPartners,
  seekingPartnersForSnapshots,
  withoutSeekingPartners,
} from '../utils/seekingPartners';
import {
  buildPublicSnapshotDeltaUpdates,
  buildPublicTournamentSnapshotUpdates,
  type PublicTournamentSnapshot,
} from '../utils/publicTournamentSnapshot';
import {
  buildChildRecordUpdates,
  estimateJsonBytes,
  getPublicSnapshotIdsForTournamentIds,
  getTouchedTournamentIdsForSyncChange,
  shouldReplayPersistedWrite,
  type SyncCollectionKey,
} from '../utils/firebaseSyncDeltas';
import { reportClientError } from '../utils/clientErrorReporting';

export type SyncStatus = 'disconnected' | 'syncing' | 'synced' | 'offline';
export type SyncStoreKey = SyncCollectionKey;

const INITIAL_CONNECTION_GRACE_MS = 8000;
const RECONNECT_GRACE_MS = 3000;

interface FirebaseSyncOptions {
  enabled?: boolean;
  pendingAuth?: boolean;
  clearOnDisable?: boolean;
  readOnly?: boolean;
  writableKeys?: SyncStoreKey[];
  childWriteKeys?: SyncStoreKey[];
  childDeleteKeys?: SyncStoreKey[];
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

const PENDING_WRITES_STORAGE_KEY = 'badminton-pending-sync-writes';

/**
 * Safety net for debounced writes: every batch is persisted to localStorage
 * BEFORE update() is called and removed only when the server acknowledges it.
 * (An offline update() never rejects, it just stays pending, so persisting only
 * on failure would lose offline edits on reload.) The key is scoped to the
 * signed-in uid so user B never replays user A's queue; with no uid nothing is
 * persisted. All localStorage access is wrapped in try/catch (private mode,
 * quota, unavailable storage).
 */
interface PersistedPendingWrites {
  savedAt: number;
  writes: Record<string, unknown>;
}

function pendingWritesKey(uid: string) {
  return `${PENDING_WRITES_STORAGE_KEY}:${uid}`;
}

function readPersistedPendingWrites(key: string): PersistedPendingWrites | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.writes) || Object.keys(parsed.writes).length === 0) return null;
    return { savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0, writes: parsed.writes };
  } catch {
    return null;
  }
}

function persistPendingWrites(key: string, writes: Record<string, unknown>) {
  try {
    if (Object.keys(writes).length === 0) {
      localStorage.removeItem(key);
      return;
    }
    const payload: PersistedPendingWrites = { savedAt: Date.now(), writes };
    localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage failures; pending writes stay in memory for this session.
  }
}

function isNetworkError(err: unknown): boolean {
  const text = `${isRecord(err) ? String(err.code ?? '') : ''} ${err instanceof Error ? err.message : ''}`;
  return /network|disconnect|unavailable|timeout|offline/i.test(text);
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
export function sanitizeMatch(match: unknown): unknown {
  if (!isRecord(match)) return match;

  const sanitized: Record<string, unknown> = { ...match };

  if (sanitized.earlyGroupIds && !Array.isArray(sanitized.earlyGroupIds)) {
    sanitized.earlyGroupIds = firebaseObjToArray(sanitized.earlyGroupIds);
  }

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
 * - Converts knockoutBracket.slots and plateBracket.slots from Firebase object to array
 */
export function sanitizeTournament(tournament: unknown): unknown {
  if (!isRecord(tournament)) return tournament;

  const sanitized: Record<string, unknown> = { ...tournament };

  if (sanitized.finalPoolMatchIds && !Array.isArray(sanitized.finalPoolMatchIds)) {
    sanitized.finalPoolMatchIds = firebaseObjToArray(sanitized.finalPoolMatchIds);
  }
  // knockoutBracket (main) and plateBracket (consolation): Firebase turns slots[] into an object.
  for (const key of ['knockoutBracket', 'plateBracket'] as const) {
    const rawBracket = sanitized[key];
    if (!isRecord(rawBracket)) continue;
    const bracket: Record<string, unknown> = { ...rawBracket };
    if (bracket.slots && !Array.isArray(bracket.slots)) {
      bracket.slots = firebaseObjToArray(bracket.slots);
    }
    if (!Array.isArray(bracket.slots)) {
      bracket.slots = [];
    }
    sanitized[key] = bracket;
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
  useSeekingPartnersStore.getState().reset();
}

export function applyPublicTournamentSnapshot(data: unknown) {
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
  // Rebuilt item by item: only id, category, first name and a contact-free note survive.
  useSeekingPartnersStore.getState().setPartners(sanitizePublicSeekingPartners(snapshot.seekingPartners));
}

export function useFirebaseSync({
  enabled = true,
  pendingAuth = false,
  clearOnDisable = false,
  readOnly = false,
  writableKeys,
  childWriteKeys = [],
  childDeleteKeys,
  publicTournamentId = null,
  replacePublicSnapshots = false,
}: FirebaseSyncOptions = {}) {
  const [status, setStatus] = useState<SyncStatus>('disconnected');
  const debounceTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendingChildWrites = useRef<Record<string, unknown>>({});
  const pendingPublicSnapshotIds = useRef<Set<string>>(new Set());
  const pendingDeletedPublicSnapshotIds = useRef<Set<string>>(new Set());
  // Last public snapshot this client published per tournament. The first
  // publish in a session is a whole snapshot (creates/repairs the node);
  // later publishes are per-child deltas against this baseline. Cleared on
  // publish failure so the next attempt self-heals with a whole snapshot.
  const lastPublishedSnapshots = useRef<Map<string, PublicTournamentSnapshot>>(new Map());
  const isRemoteUpdate = useRef(false);
  // Unacked batches survive effect re-runs; reset when the signed-in uid changes.
  const queueState = useRef<{ uid: string | null; unacked: Map<number, Record<string, unknown>>; seq: number; replayed: boolean }>(
    { uid: null, unacked: new Map(), seq: 0, replayed: false }
  );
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
      pendingPublicSnapshotIds.current.clear();
      pendingDeletedPublicSnapshotIds.current.clear();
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
      const pendingPublicSnapshotSet = pendingPublicSnapshotIds.current;
      const pendingDeletedPublicSnapshotSet = pendingDeletedPublicSnapshotIds.current;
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
          // Zustand store subscribers fire synchronously during setState, so the
          // remote-echo flag can be cleared synchronously once applyRemote returns.
          // An async clear window would wrongly swallow unrelated local writes.
          isRemoteUpdate.current = true;

          try {
            applyPublicTournamentSnapshot(snap.val());
          } catch (err) {
            console.error(`Error processing public Firebase data for ${publicTournamentId}:`, err);
          } finally {
            isRemoteUpdate.current = false;
          }

          publicSnapshotLoaded = true;
          syncPublicStatus();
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
        pendingPublicSnapshotSet.clear();
        pendingDeletedPublicSnapshotSet.clear();
      };
    }

    // Pending-write queue, scoped to the signed-in uid. `unacked` holds batches
    // sent to update() that the server has not acknowledged yet.
    const uid = getFirebaseAuth()?.currentUser?.uid ?? null;
    const storageKey = uid ? pendingWritesKey(uid) : null;
    if (queueState.current.uid !== uid) {
      queueState.current = { uid, unacked: new Map(), seq: 0, replayed: false };
    }
    const queue = queueState.current;
    const unacked = queue.unacked;

    const persistQueue = () => {
      if (!storageKey) return;
      // Older batches first, newest pending writes win.
      persistPendingWrites(storageKey, Object.assign({}, ...unacked.values(), pendingChildWrites.current));
    };

    // Replay what a previous session left behind (offline edits, tab closed in
    // the debounce window). Replaying blindly could clobber newer remote data
    // written by someone else meanwhile, so a path is skipped when the remote
    // record is newer than when the queue was saved (shouldReplayPersistedWrite),
    // or when a newer local write for the same path is already queued.
    const replayPersistedWrites = () => {
      if (queue.replayed) return;
      queue.replayed = true;
      const persisted = storageKey ? readPersistedPendingWrites(storageKey) : null;
      if (!persisted) return;
      const paths = Object.keys(persisted.writes);
      // Hold the queue in `unacked` while filtering so other persists keep it.
      const holdId = ++queue.seq;
      unacked.set(holdId, persisted.writes);
      Promise.all(paths.map((path) => new Promise<boolean>((resolve) => {
        if (path in pendingChildWrites.current) return resolve(false);
        onValue(ref(db, path), (snap) => {
          resolve(shouldReplayPersistedWrite(persisted.writes[path], snap.val(), persisted.savedAt));
        }, () => resolve(true), { onlyOnce: true });
      }))).then((keep) => {
        const writes: Record<string, unknown> = {};
        paths.forEach((path, i) => {
          if (keep[i] && !(path in pendingChildWrites.current)) writes[path] = persisted.writes[path];
        });
        unacked.delete(holdId);
        if (Object.keys(writes).length === 0) {
          persistQueue();
          return;
        }
        sendBatch(db, writes, 'persisted replay');
      });
    };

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
    const pendingPublicSnapshotSet = pendingPublicSnapshotIds.current;
    const pendingDeletedPublicSnapshotSet = pendingDeletedPublicSnapshotIds.current;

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

    stores.forEach((store) => {
      const { key } = store;
      // Read-only viewers can't read the private `pairs` node (it holds player
      // phone/email). They get team names from the sanitized public snapshots.
      const useSnapshotPairs = key === 'pairs' && readOnly;
      const path = useSnapshotPairs ? 'publicTournaments' : store.path;
      const applyRemote = useSnapshotPairs
        ? (data: unknown) => {
            const merged: Record<string, unknown> = {};
            if (isRecord(data)) {
              for (const snapshot of Object.values(data)) {
                if (isRecord(snapshot)) Object.assign(merged, sanitizeRecord(snapshot.pairs));
              }
            }
            usePairStore.setState({ pairs: merged as ReturnType<typeof usePairStore.getState>['pairs'] });
          }
        : store.applyRemote;
      const dbRef = ref(db, path);
      const unsubscribe = onValue(
        dbRef,
        (snap) => {
          // Zustand store subscribers fire synchronously during setState, so the
          // remote-echo flag can be cleared synchronously once applyRemote returns.
          // An async clear window would wrongly swallow unrelated local writes
          // that happen right after a remote update (e.g. derived status writes).
          isRemoteUpdate.current = true;

          try {
            applyRemote(snap.val());
          } catch (err) {
            console.error(`Error processing Firebase data for ${key}:`, err);
          } finally {
            isRemoteUpdate.current = false;
          }

          initialLoads.add(key);
          syncStatusFromProgress();

          if (!readOnly && initialLoads.size === stores.length && !hasPublishedAfterInitialLoad) {
            hasPublishedAfterInitialLoad = true;
            debouncedPublicSnapshotSync(db, replacePublicSnapshots);
          }
        },
        (err) => {
          console.error(`Firebase listener error for ${key}:`, err);
          clearDisconnectTimer();
          setStatus('disconnected');
        }
      );

      unsubscribers.push(unsubscribe);
    });

    if (!readOnly) replayPersistedWrites();

    const storeUnsubscribers: (() => void)[] = [];
    const canWriteStore = (key: SyncStoreKey) => !writableKeys || writableKeys.includes(key);
    const canPatchChild = (key: SyncStoreKey) => childWriteKeys.length === 0 || childWriteKeys.includes(key);
    const canDeleteChild = (key: SyncStoreKey) => !childDeleteKeys || childDeleteKeys.includes(key);

    const handlePageHide = () => {
      flushPendingWrites(db);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingWrites(db);
      }
    };

    if (!readOnly) {
      // Zustand → Firebase (outgoing local changes)
      stores.forEach(({ key, path }) => {
        if (!canWriteStore(key)) return;
        let storeUnsub: (() => void) | null = null;

        switch (key) {
          case 'tournaments':
            storeUnsub = useTournamentStore.subscribe((state, prevState) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.tournaments, db, prevState.tournaments);
              debouncedPublicSnapshotSyncForChange(key, state.tournaments, prevState.tournaments, db);
            });
            break;
          case 'pairs':
            storeUnsub = usePairStore.subscribe((state, prevState) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.pairs, db, prevState.pairs);
              debouncedPublicSnapshotSyncForChange(key, state.pairs, prevState.pairs, db);
            });
            break;
          case 'matches':
            storeUnsub = useMatchStore.subscribe((state, prevState) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.matches, db, prevState.matches);
              debouncedPublicSnapshotSyncForChange(key, state.matches, prevState.matches, db);
            });
            break;
          case 'groups':
            storeUnsub = useGroupStore.subscribe((state, prevState) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.groups, db, prevState.groups);
              debouncedPublicSnapshotSyncForChange(key, state.groups, prevState.groups, db);
            });
            break;
          case 'courts':
            storeUnsub = useCourtStore.subscribe((state, prevState) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.courts, db, prevState.courts);
              debouncedPublicSnapshotSyncForChange(key, state.courts, prevState.courts, db);
            });
            break;
          case 'scoreHistory':
            storeUnsub = useScoreHistoryStore.subscribe((state, prevState) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.events, db, prevState.events);
            });
            break;
          case 'announcements':
            storeUnsub = useAnnouncementStore.subscribe((state, prevState) => {
              if (isRemoteUpdate.current) return;
              debouncedSync(key, path, state.announcements, db, prevState.announcements);
              debouncedPublicSnapshotSyncForChange(key, state.announcements, prevState.announcements, db);
            });
            break;
        }

        if (storeUnsub) storeUnsubscribers.push(storeUnsub);
      });

      // Initial push: if local data exists and Firebase is empty, push up
      if (!initialized.current && !writableKeys) {
        initialized.current = true;
        stores.forEach(({ key: _key, getState, path }) => {
          if (!canWriteStore(_key)) return;
          const localData = getState();
          if (localData && Object.keys(localData).length > 0) {
            const dbRef = ref(db, path);
            onValue(dbRef, (snap) => {
              if (!snap.exists()) {
                debouncedSync(_key, path, localData, db, {});
              }
            }, { onlyOnce: true });
          }
        });
      }

      // Flush pending debounced writes when the tab is hidden or closing so
      // edits made within the debounce window are not lost.
      window.addEventListener('pagehide', handlePageHide);
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    function debouncedSync(
      key: SyncStoreKey,
      path: string,
      data: Record<string, unknown>,
      database: Database,
      previousData: Record<string, unknown> = {}
    ) {
      if (!canPatchChild(key)) {
        return;
      }

      const { updates, deletedChildIds } = buildChildRecordUpdates(path, data, previousData);
      if (deletedChildIds.length > 0 && !canDeleteChild(key)) {
        deletedChildIds.forEach((childId) => {
          delete updates[`${path}/${childId}`];
        });
      }

      if (Object.keys(updates).length === 0) return;
      debouncedChildPatchSync(key, updates, database);
    }

    function debouncedChildPatchSync(key: SyncStoreKey, updates: Record<string, unknown>, database: Database) {
      Object.entries(updates).forEach(([childPath, childValue]) => {
        pendingChildWrites.current[childPath] = stripUndefined(childValue);
      });

      if (debounceTimers.current.__childBatch) {
        clearTimeout(debounceTimers.current.__childBatch);
      }

      setStatus('syncing');
      debounceTimers.current.__childBatch = setTimeout(() => {
        delete debounceTimers.current.__childBatch;
        sendPendingWrites(database, key);
      }, 300);
    }

    function sendPendingWrites(database: Database, context: string) {
      const updates = pendingChildWrites.current;
      pendingChildWrites.current = {};
      if (Object.keys(updates).length === 0) return;
      sendBatch(database, updates, context);
    }

    function sendBatch(database: Database, updates: Record<string, unknown>, context: string, isSingleRetry = false) {
      // Persist BEFORE sending; removed only on server ack (see persistQueue).
      const batchId = ++queue.seq;
      unacked.set(batchId, updates);
      persistQueue();

      update(ref(database), updates)
        .then(() => {
          unacked.delete(batchId);
          persistQueue();
          setStatus('synced');
        })
        .catch((err) => {
          console.error(`Firebase atomic child sync error for ${context}:`, err);
          unacked.delete(batchId);
          const paths = Object.keys(updates);
          if (isNetworkError(err)) {
            // Transient: merge back (newer pending writes win) and keep persisted.
            pendingChildWrites.current = { ...updates, ...pendingChildWrites.current };
            persistQueue();
            clearDisconnectTimer();
            setStatus('disconnected');
          } else if (paths.length > 1 && !isSingleRetry) {
            // One rejected path (e.g. PERMISSION_DENIED) fails the whole atomic
            // update; retry per path so the good writes still land.
            paths.forEach((path) => sendBatch(database, { [path]: updates[path] }, context, true));
          } else {
            // Permanently failing path: drop it (never re-merged into future
            // batches) and tell the organizer.
            persistQueue();
            clearDisconnectTimer();
            setStatus('disconnected');
            reportClientError({
              source: 'sync-permanent-failure',
              error: err,
              context: { syncContext: context, paths: paths.join(',').slice(0, 200) },
            });
            useToastStore.getState().addToast({
              type: 'error',
              message: `Some changes could not be saved (${paths.join(', ')}) and were discarded.`,
              duration: 8000,
            });
          }
        });
    }

    function flushPendingWrites(database: Database) {
      if (debounceTimers.current.__childBatch) {
        clearTimeout(debounceTimers.current.__childBatch);
        delete debounceTimers.current.__childBatch;
      }
      if (Object.keys(pendingChildWrites.current).length === 0) return;
      // sendBatch persists the batch before update(), so a page unload is covered.
      sendPendingWrites(database, 'pending write flush');
    }

    function debouncedPublicSnapshotSyncForChange(
      key: SyncStoreKey,
      data: Record<string, unknown>,
      previousData: Record<string, unknown>,
      database: Database
    ) {
      const { changedChildIds, deletedChildIds } = buildChildRecordUpdates('', data, previousData);
      const publishableChildIds = changedChildIds.filter((childId) => (
        !deletedChildIds.includes(childId) || canDeleteChild(key)
      ));
      if (publishableChildIds.length === 0) return;

      const touchedTournamentIds = getTouchedTournamentIdsForSyncChange(key, data, previousData, publishableChildIds);
      const publicSnapshotIds = getPublicSnapshotIdsForTournamentIds(
        touchedTournamentIds,
        useTournamentStore.getState().tournaments,
        key === 'tournaments'
          ? previousData as ReturnType<typeof useTournamentStore.getState>['tournaments']
          : {}
      );

      publicSnapshotIds.forEach((tournamentId) => pendingPublicSnapshotIds.current.add(tournamentId));
      if (key === 'tournaments') {
        deletedChildIds
          .filter(() => canDeleteChild(key))
          .forEach((tournamentId) => pendingDeletedPublicSnapshotIds.current.add(tournamentId));
      }

      debouncedPublicSnapshotSync(database);
    }

    function debouncedPublicSnapshotSync(database: Database, allTournamentIds = false) {
      if (debounceTimers.current.publicTournaments) {
        clearTimeout(debounceTimers.current.publicTournaments);
      }
      setStatus('syncing');
      debounceTimers.current.publicTournaments = setTimeout(() => {
        writePublicSnapshots(database, allTournamentIds)
          .then(() => setStatus('synced'))
          .catch((err) => {
            console.error('Firebase public snapshot sync error:', err);
            // Baseline may no longer match what is published; force the
            // next publish for every tournament to be a whole snapshot.
            lastPublishedSnapshots.current.clear();
            reportClientError({ source: 'public-snapshot-sync', error: err });
            clearDisconnectTimer();
            setStatus('disconnected');
          });
      }, 300);
    }

    function writePublicSnapshots(database: Database, allTournamentIds = false) {
      if (allTournamentIds) {
        pendingPublicSnapshotIds.current.clear();
        Object.keys(useTournamentStore.getState().tournaments).forEach((tournamentId) => {
          pendingPublicSnapshotIds.current.add(tournamentId);
        });
      }

      const tournamentIds = Array.from(pendingPublicSnapshotIds.current);
      const deletedTournamentIds = Array.from(pendingDeletedPublicSnapshotIds.current);
      pendingPublicSnapshotIds.current.clear();
      pendingDeletedPublicSnapshotIds.current.clear();

      if (tournamentIds.length === 0 && deletedTournamentIds.length === 0) {
        return Promise.resolve();
      }

      const scopedUpdates = buildPublicTournamentSnapshotUpdates({
        tournamentIds,
        deletedTournamentIds,
        tournaments: useTournamentStore.getState().tournaments,
        pairs: usePairStore.getState().pairs,
        matches: useMatchStore.getState().matches,
        groups: useGroupStore.getState().groups,
        courts: useCourtStore.getState().courts,
        announcements: useAnnouncementStore.getState().announcements,
        // Only snapshots whose requests this client has fully loaded get a list; the others
        // keep whatever is published (see preserveUnknownSeekingPartners).
        seekingPartners: seekingPartnersForSnapshots(
          tournamentIds,
          useTournamentStore.getState().tournaments,
          useRegistrationRequestStore.getState().requests,
          useRegistrationRequestStore.getState().loadedTournamentIds,
          Date.now()
        ),
      });

      // First publish per tournament (or an explicit replace-all) writes the
      // whole snapshot; later publishes write only changed children.
      const updates: Record<string, unknown> = {};
      Object.entries(scopedUpdates).forEach(([path, snapshot]) => {
        const tournamentId = path.slice('publicTournaments/'.length);
        if (!snapshot) {
          updates[path] = null;
          lastPublishedSnapshots.current.delete(tournamentId);
          return;
        }
        const baseline = allTournamentIds
          ? undefined
          : lastPublishedSnapshots.current.get(tournamentId);
        if (baseline) {
          Object.assign(updates, buildPublicSnapshotDeltaUpdates(tournamentId, baseline, snapshot));
        } else {
          updates[path] = snapshot;
        }
        // Optimistic baseline: a failed publish clears all baselines in the
        // caller's catch, so the next attempt republishes whole snapshots.
        // Keep the previously known seeking-partner list in the baseline
        // when this snapshot's list is unknown, so a later known list diffs
        // against what is actually published.
        lastPublishedSnapshots.current.set(tournamentId, {
          ...snapshot,
          ...(!('seekingPartners' in snapshot) && baseline?.seekingPartners
            ? { seekingPartners: baseline.seekingPartners }
            : {}),
        });
      });

      if (Object.keys(updates).length === 0) return Promise.resolve();
      const outgoing = preserveUnknownSeekingPartners(updates);
      if (import.meta.env.DEV) {
        console.debug(
          `[sync] public snapshot publish: ${Object.keys(outgoing).length} paths, ~${estimateJsonBytes(outgoing)} bytes`
        );
      }
      return update(ref(database), stripUndefined(outgoing) as Record<string, unknown>).catch((err) => {
        // Database rules that predate `seekingPartners` reject the whole atomic update. Retry
        // once without the list so scores and teams keep publishing until the rules are deployed.
        const stripped = withoutSeekingPartners(outgoing);
        const code = String((err as { code?: unknown })?.code ?? '').toLowerCase();
        const message = String((err as { message?: unknown })?.message ?? '').toLowerCase();
        const denied = code.includes('permission') || message.includes('permission');
        if (!denied || JSON.stringify(stripped) === JSON.stringify(outgoing)) throw err;
        return update(ref(database), stripUndefined(stripped) as Record<string, unknown>).then(() => {
          // The partner list did not publish; forget it in the baselines so
          // the next delta retries it instead of diffing against a phantom.
          lastPublishedSnapshots.current.forEach((baseline, tournamentId) => {
            if (baseline.seekingPartners) {
              const { seekingPartners: _dropped, ...rest } = baseline;
              void _dropped;
              lastPublishedSnapshots.current.set(tournamentId, rest);
            }
          });
        });
      });
    }

    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearDisconnectTimer();
      unsubscribers.forEach(fn => fn());
      storeUnsubscribers.forEach(fn => fn());
      Object.values(debounceTimers.current).forEach(clearTimeout);
      pendingChildWrites.current = {};
      pendingPublicSnapshotSet.clear();
      pendingDeletedPublicSnapshotSet.clear();
    };
  }, [enabled, pendingAuth, clearOnDisable, readOnly, writableKeys, childWriteKeys, childDeleteKeys, publicTournamentId, replacePublicSnapshots]);

  return status;
}
