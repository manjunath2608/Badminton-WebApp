import type { WeeklyStart } from './weeklyStart';
import { validateSessionStart } from './sessionSlots';
import { useEffect, useState } from 'react';
import { get, onValue, ref, runTransaction, update } from 'firebase/database';
import { saveWeeklySession } from './saveSession';
import { getFirebaseAuth, getFirebaseDatabase } from '../lib/firebase';
import { fetchSchedule, type Session, type Sessions } from './schedule';
import { type Member, type Members, playerKey, nextWeekBookings } from './club';

const boardPath = 'weeklyClub';
type Source = 'loading' | 'sheet' | 'app';

export function useWeeklySchedule(initial?: WeeklyStart, directory = true) {
  const db = getFirebaseDatabase();
  const [source, setSource] = useState<Source>(initial ? 'app' : 'loading');
  const [live, setLive] = useState<{ source: 'sheet' | 'app'; sessions: Sessions; members: Members } | null>(() =>
    initial ? { source: 'app', sessions: initial.sessions, members: initial.members } : null,
  );
  const records = live?.sessions ?? null;
  const members = live?.members ?? {};
  const [sheetError, setSheetError] = useState('');
  const [dbError, setDbError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    // Retire the roster snapshot saved by v2.1.5 on this device.
    try { localStorage.removeItem('weekly-board:v1:' + (db?.app.options.databaseURL ?? 'sheet')); }
    catch { /* Storage is optional. */ }
  }, [db]);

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
      ref(db, directory ? boardPath : boardPath + '/sessions'),
      (snapshot) => {
        clearTimeout(timer);
        setDbError('');
        if (!directory || snapshot.exists()) {
          setLive({
            source: 'app',
            members: directory ? snapshot.child('members').val() ?? {} : {},
            sessions: (directory ? snapshot.child('sessions') : snapshot).val() ?? {},
          });
          setSource('app');
        } else {
          setLive(previous => previous?.source === 'sheet' ? previous : null);
          setSource('sheet');
        }
      },
      () => {
        clearTimeout(timer);
        setSource('loading');
        setLive(null);
        setDbError(
          'App storage is unavailable. Check the connection and weekly database rules.',
        );
      },
    );
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [db, refresh, directory]);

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
          setLive({ source: 'sheet', sessions, members: {} });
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
    if (!db || source !== 'sheet' || live?.source !== 'sheet' || sheetError || dbError)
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
    setLive((latest) =>
      latest?.source === 'app' && (latest.sessions[id]?.revision ?? 0) < value.revision
        ? { ...latest, sessions: { ...latest.sessions, [id]: value } }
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
      !!db && !dbError && !sheetError && live?.source === 'sheet' && source === 'sheet',
    retry: () => setRefresh((value) => value + 1),
    importSheet,
    saveSession,
  };
}
