import { useEffect, useRef, useState } from 'react';
import { ref, onValue, set, off } from 'firebase/database';
import { getFirebaseDatabase, isFirebaseConfigured } from '../lib/firebase';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useAnnouncementStore } from '../stores/announcementStore';

export type SyncStatus = 'disconnected' | 'syncing' | 'synced' | 'offline';

/**
 * Firebase Realtime Database rejects writes containing `undefined` values,
 * causing the entire set() call to fail silently (error caught but data lost).
 * This recursively strips undefined values, replacing them with null.
 */
function stripUndefined(obj: any): any {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(stripUndefined);

  const cleaned: Record<string, any> = {};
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
function firebaseObjToArray(obj: any): any[] {
  if (Array.isArray(obj)) return obj;
  if (obj && typeof obj === 'object') {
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
function sanitizeMatch(match: any): any {
  if (!match || typeof match !== 'object') return match;

  const sanitized = { ...match };

  // Fix score.sets - Firebase converts arrays to objects
  if (sanitized.score && typeof sanitized.score === 'object') {
    sanitized.score = { ...sanitized.score };
    if (sanitized.score.sets && !Array.isArray(sanitized.score.sets)) {
      sanitized.score.sets = firebaseObjToArray(sanitized.score.sets);
    }
    if (!sanitized.score.sets) {
      sanitized.score.sets = [];
    }
    // Ensure each set has the right shape
    sanitized.score.sets = sanitized.score.sets.map((s: any) => ({
      pair1Points: s?.pair1Points ?? 0,
      pair2Points: s?.pair2Points ?? 0,
      isComplete: s?.isComplete ?? false,
      ...(s?.winnerId ? { winnerId: s.winnerId } : {}),
    }));
    // Ensure numeric fields
    sanitized.score.setsWonByPair1 = sanitized.score.setsWonByPair1 ?? 0;
    sanitized.score.setsWonByPair2 = sanitized.score.setsWonByPair2 ?? 0;
    sanitized.score.totalPointsPair1 = sanitized.score.totalPointsPair1 ?? 0;
    sanitized.score.totalPointsPair2 = sanitized.score.totalPointsPair2 ?? 0;
    sanitized.score.isComplete = sanitized.score.isComplete ?? false;
  }

  return sanitized;
}

/**
 * Sanitize group data from Firebase.
 * - Converts pairIds and matchIds from Firebase objects to arrays
 */
function sanitizeGroup(group: any): any {
  if (!group || typeof group !== 'object') return group;

  const sanitized = { ...group };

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
function sanitizeTournament(tournament: any): any {
  if (!tournament || typeof tournament !== 'object') return tournament;

  const sanitized = { ...tournament };

  if (sanitized.knockoutBracket && typeof sanitized.knockoutBracket === 'object') {
    sanitized.knockoutBracket = { ...sanitized.knockoutBracket };
    if (sanitized.knockoutBracket.slots && !Array.isArray(sanitized.knockoutBracket.slots)) {
      sanitized.knockoutBracket.slots = firebaseObjToArray(sanitized.knockoutBracket.slots);
    }
    if (!sanitized.knockoutBracket.slots) {
      sanitized.knockoutBracket.slots = [];
    }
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
function sanitizeRecord(data: any, itemSanitizer?: (item: any) => any): Record<string, any> {
  if (!data || typeof data !== 'object') return {};

  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    result[key] = itemSanitizer ? itemSanitizer(value) : value;
  }
  return result;
}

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
      { key: 'announcements', getState: () => useAnnouncementStore.getState().announcements, path: 'announcements' },
    ];

    // Firebase → Zustand (incoming remote changes)
    const unsubscribers: (() => void)[] = [];

    stores.forEach(({ key, path }) => {
      const dbRef = ref(db, path);
      onValue(dbRef, (snap) => {
        const data = snap.val();
        if (!data) return;

        isRemoteUpdate.current = true;

        try {
          switch (key) {
            case 'tournaments':
              useTournamentStore.setState({ tournaments: sanitizeRecord(data, sanitizeTournament) });
              break;
            case 'pairs':
              usePairStore.setState({ pairs: sanitizeRecord(data) });
              break;
            case 'matches':
              useMatchStore.setState({ matches: sanitizeRecord(data, sanitizeMatch) });
              break;
            case 'groups':
              useGroupStore.setState({ groups: sanitizeRecord(data, sanitizeGroup) });
              break;
            case 'courts':
              useCourtStore.setState({ courts: sanitizeRecord(data) });
              break;
            case 'scoreHistory':
              useScoreHistoryStore.setState({ events: sanitizeRecord(data) });
              break;
            case 'announcements':
              useAnnouncementStore.setState({ announcements: sanitizeRecord(data) });
              break;
          }
        } catch (err) {
          console.error(`Error processing Firebase data for ${key}:`, err);
        }

        setTimeout(() => { isRemoteUpdate.current = false; }, 50);
      });

      unsubscribers.push(() => off(dbRef));
    });

    // Zustand → Firebase (outgoing local changes)
    const storeUnsubscribers: (() => void)[] = [];

    stores.forEach(({ key, path }) => {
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
        case 'announcements':
          storeUnsub = useAnnouncementStore.subscribe((state) => {
            if (isRemoteUpdate.current) return;
            debouncedSync(key, path, state.announcements, db);
          });
          break;
      }

      if (storeUnsub) storeUnsubscribers.push(storeUnsub);
    });

    // Initial push: if local data exists and Firebase is empty, push up
    if (!initialized.current) {
      initialized.current = true;
      stores.forEach(({ key: _key, getState, path }) => {
        const localData = getState();
        if (localData && Object.keys(localData).length > 0) {
          const dbRef = ref(db, path);
          onValue(dbRef, (snap) => {
            if (!snap.exists()) {
              set(dbRef, stripUndefined(localData)).catch(console.error);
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
        const cleanData = stripUndefined(data);
        set(dbRef, cleanData)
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
