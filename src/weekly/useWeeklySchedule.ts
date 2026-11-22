import { useEffect, useState } from 'react';
import { onValue, ref, runTransaction } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import { fetchSchedule, type Session, type Sessions } from './schedule';

const boardPath = 'weeklyClub';
type Source = 'loading' | 'sheet' | 'app';

export function useWeeklySchedule() {
  const [source, setSource] = useState<Source>('loading');
  const [sheetRecords, setSheetRecords] = useState<Sessions | null>(null);
  const [appRecords, setAppRecords] = useState<Sessions | null>(null);
  const records = source === 'app' ? appRecords : source === 'sheet' ? sheetRecords : null;
  const [sheetError, setSheetError] = useState('');
  const [dbError, setDbError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const db = getFirebaseDatabase();

  useEffect(() => {
    if (!db) { setSource('sheet'); return; }
    const timer = setTimeout(() => setDbError('Could not reach app storage. Check your connection.'), 15000);
    const unsubscribe = onValue(ref(db, boardPath), snapshot => {
      clearTimeout(timer);
      setDbError('');
      if (snapshot.exists()) {
        setAppRecords(snapshot.child('sessions').val() ?? {});
        setSource('app');
      } else {
        setSource('sheet');
      }
    }, () => {
      clearTimeout(timer);
      setDbError('App storage is unavailable. Check the connection and weekly database rules.');
    });
    return () => { clearTimeout(timer); unsubscribe(); };
  }, [db, refresh]);

  useEffect(() => {
    if (source !== 'sheet') return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const sessions = await fetchSchedule(AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]));
        if (!controller.signal.aborted) { setSheetRecords(sessions); setSheetError(''); }
      } catch (err) {
        if (!controller.signal.aborted) setSheetError(err instanceof Error ? err.message : 'Could not refresh the sheet.');
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 60000);
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [source, refresh]);

  async function importSheet() {
    if (!db || source !== 'sheet' || !records || sheetError || dbError) throw new Error('The schedule is unavailable for import.');
    const latest = await fetchSchedule(AbortSignal.timeout(30000));
    const result = await runTransaction(ref(db, boardPath), current =>
      current ? undefined : { managed: true, sessions: latest }, { applyLocally: false });
    if (!result.committed) throw new Error('Another organizer already imported the schedule.');
  }

  async function saveSession(id: string, value: Session, expectedRevision: number) {
    if (!db || source !== 'app') throw new Error('App storage is unavailable.');
    const result = await runTransaction(ref(db, boardPath + '/sessions/' + id), (current: Session | null) =>
      (current?.revision ?? 0) === expectedRevision ? value : undefined, { applyLocally: false });
    if (!result.committed) throw new Error('Another organizer changed this session. Close the editor and reopen it to use the latest roster.');
  }

  return { source, records, sheetError: source === 'sheet' ? sheetError : '', dbError,
    canImport: !!db && !dbError && !sheetError && records !== null && source === 'sheet',
    retry: () => setRefresh(value => value + 1), importSheet, saveSession };
}
