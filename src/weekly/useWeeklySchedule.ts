import { validateSessionStart } from './sessionSlots';
import { useEffect, useState } from 'react';
import { get, onValue, ref, runTransaction, update } from 'firebase/database';
import { saveWeeklySession } from './saveSession';
import { getFirebaseAuth, getFirebaseDatabase } from '../lib/firebase';
import { fetchSchedule, type Session, type Sessions } from './schedule';

import { type Member, type Members, playerKey, nextWeekBookings } from './club';

const boardPath = 'weeklyClub';
type Source = 'loading' | 'sheet' | 'app';

export function useWeeklySchedule() {
  const [source, setSource] = useState<Source>('loading');
  const [sheetRecords, setSheetRecords] = useState<Sessions | null>(null);
  const [appRecords, setAppRecords] = useState<Sessions | null>(null);
  const records =
    source === 'app' ? appRecords : source === 'sheet' ? sheetRecords : null;
  const [members, setMembers] = useState<Members>({});
  const [sheetError, setSheetError] = useState('');
  const [dbError, setDbError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const db = getFirebaseDatabase();

  useEffect(() => {
    if (!db) {
      setSource('sheet');
      return;
    }
    const timer = setTimeout(
      () => setDbError('Could not reach app storage. Check your connection.'),
      15000,
    );
    const unsubscribe = onValue(
      ref(db, boardPath),
      (snapshot) => {
        clearTimeout(timer);
        setDbError('');
        if (snapshot.exists()) {
          setMembers(snapshot.child('members').val() ?? {});
          setAppRecords(snapshot.child('sessions').val() ?? {});
          setSource('app');
        } else {
          setSource('sheet');
        }
      },
      () => {
        clearTimeout(timer);
        setDbError(
          'App storage is unavailable. Check the connection and weekly database rules.',
        );
      },
    );
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [db, refresh]);

  useEffect(() => {
    if (source !== 'sheet') return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const sessions = await fetchSchedule(
          AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
        );
        if (!controller.signal.aborted) {
          setSheetRecords(sessions);
          setSheetError('');
        }
      } catch (err) {
        if (!controller.signal.aborted)
          setSheetError(
            err instanceof Error ? err.message : 'Could not refresh the sheet.',
          );
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 60000);
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [source, refresh]);

  async function importSheet() {
    if (!db || source !== 'sheet' || !records || sheetError || dbError)
      throw new Error('The schedule is unavailable for import.');
    const latest = await fetchSchedule(AbortSignal.timeout(30000));
    const result = await runTransaction(
      ref(db, boardPath),
      (current) => (current ? undefined : { managed: true, sessions: latest }),
      { applyLocally: false },
    );
    if (!result.committed)
      throw new Error('Another organizer already imported the schedule.');
  }

  async function saveSession(
    id: string,
    value: Session,
    expectedRevision: number,
  ) {
    if (!db || source !== 'app') throw new Error('App storage is unavailable.');
    const user = getFirebaseAuth()?.currentUser;
    if (!user) throw Error('Sign in as a club admin or owner to save a session.');
    const url = new URL(ref(db, boardPath + '/sessions/' + id).toString());
    url.pathname += '.json';
    await saveWeeklySession(url, value, expectedRevision, () => user.getIdToken());
    // The HTTP acknowledgement may arrive before the realtime listener catches up.
    setAppRecords((latest) =>
      (latest?.[id]?.revision ?? 0) < value.revision
        ? { ...latest, [id]: value }
        : latest,
    );
  }

  async function saveMember(member: Member, previous?: Member) {
    if (!db || source !== 'app')
      throw Error('Import the schedule before editing members.');
    const result = await runTransaction(
      ref(db, boardPath + '/members/' + playerKey(member.name)),
      (current: Member | null) =>
        current?.tier === previous?.tier &&
        current?.name === previous?.name &&
        current?.removed === previous?.removed
          ? member
          : undefined,
      { applyLocally: false },
    );
    if (!result.committed)
      throw Error(
        'Another organizer changed this player. Close this dialog and reopen the player to see their current details.',
      );
  }
  async function repeatWeek(expected: ReturnType<typeof nextWeekBookings>) {
    if (!db || source !== 'app' || !expected.length)
      throw Error('No sessions to repeat.');
    const sessionsRef = ref(db, boardPath + '/sessions');
    const latest = (await get(sessionsRef)).val();
    if (!latest || JSON.stringify(nextWeekBookings(latest)) !== JSON.stringify(expected)) {
      throw Error('The schedule changed. Review the week before repeating it.');
    }
    for (const { session } of expected) validateSessionStart(session.startsAt);
    // Stable target IDs make simultaneous repeats idempotent. Update only the new
    // sessions so existing rosters and revision checks are untouched.
    const additions: Sessions = {};
    for (const {sourceId, session} of expected) {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(sourceId + '/' + session.startsAt));
      const id = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
      additions['week-' + id] = session;
    }
    await update(sessionsRef, additions);
  }
  return {
    source,
    records,
    members,
    saveMember,
    repeatWeek,
    sheetError: source === 'sheet' ? sheetError : '',
    dbError,
    canImport:
      !!db && !dbError && !sheetError && records !== null && source === 'sheet',
    retry: () => setRefresh((value) => value + 1),
    importSheet,
    saveSession,
  };
}
