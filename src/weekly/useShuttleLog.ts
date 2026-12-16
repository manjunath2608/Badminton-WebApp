import { useEffect, useState } from 'react';
import { onValue, ref, runTransaction } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';

export type ShuttleLog = {
  usage: Record<string, number> | null;
  error: string;
  save: (id: string, expected: number | undefined, next: number | null) => Promise<void>;
};

export function useShuttleLog(enabled: boolean): ShuttleLog {
  const [usage, setUsage] = useState<ShuttleLog['usage']>(null);
  const [error, setError] = useState('');
  const db = enabled ? getFirebaseDatabase() : null;
  useEffect(() => {
    if (!db) return;
    return onValue(ref(db, 'weeklyShuttles'), snapshot => {
      setUsage(snapshot.val() ?? {});
      setError('');
    }, () => {
      setUsage(null);
      setError('Shuttle counts are unavailable. Please reload the page.');
    });
  }, [db]);

  async function save(id: string, expected: number | undefined, next: number | null) {
    if (!db || !usage || !navigator.onLine) throw Error('Connect to the internet to save shuttle use.');
    if (next !== null && (!Number.isSafeInteger(next) || next < 0))
      throw Error('Enter a whole number of shuttles.');
    const result = await runTransaction(
      ref(db, 'weeklyShuttles/' + id),
      current => (current ?? undefined) === expected ? next : undefined,
      { applyLocally: false },
    ).catch(() => { throw Error('Could not save. Check that the session is still available.'); });
    if (!result.committed) throw Error('Another organizer updated this count. Reopen it to see the latest value.');
  }
  return { usage: db ? usage : null, error: db ? error : '', save };
}
