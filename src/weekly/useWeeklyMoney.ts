import { useEffect, useState } from 'react';
import { onValue, ref, runTransaction } from 'firebase/database';
import { getFirebaseDatabase } from '../lib/firebase';
import type { Ledger, StatusMap } from './finance';

type MoneyBook = { ledger?: Ledger; statuses?: StatusMap };
export function useWeeklyStatuses() {
  const [statuses, setStatuses] = useState<StatusMap | null>(() =>
    getFirebaseDatabase() ? null : {},
  );
  const [error, setError] = useState('');
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!db) return;
    return onValue(
      ref(db, 'weeklyMoney/statuses'),
      (s) => {
        setStatuses(s.val() ?? {});
        setError('');
      },
      () => setError('Payment statuses are currently unavailable.'),
    );
  }, []);
  return { statuses, error };
}
// The private listener exists only while an authenticated organizer has Payments open.
export function useWeeklyLedger() {
  const [ledger, setLedger] = useState<Ledger | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!db) return;
    return onValue(
      ref(db, 'weeklyMoney'),
      (s) => {
        setLedger(s.child('ledger').val() ?? {});
        setError('');
      },
      () => {
        setLedger(null);
        setError('The payment ledger is unavailable.');
      },
    );
  }, []);
  async function change(mutate: (current: Ledger) => Ledger) {
    const db = getFirebaseDatabase();
    if (!db || !ledger) throw Error('The payment ledger is still loading.');
    const result = await runTransaction(
      ref(db, 'weeklyMoney'),
      (book: MoneyBook | null) => {
        const next = mutate(book?.ledger ?? {});
        const statuses: StatusMap = {};
        for (const [id, rows] of Object.entries(next.payments ?? {}))
          statuses[id] = Object.fromEntries(
            Object.entries(rows).map(([key, p]) => [key, p.status]),
          );
        return { ledger: next, statuses };
      },
      { applyLocally: false },
    );
    if (!result.committed)
      throw Error('Payment was not saved. Please try again.');
  }
  return { ledger, error, change };
}
