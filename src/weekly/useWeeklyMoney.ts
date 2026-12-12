import {
  saveRosterRemoval,
  rosterRemovalPatch,
  type RemovalChoice,
  type RemovalRequest,
} from './rosterRemoval';
import { useEffect, useState } from 'react';
import { onValue, ref, runTransaction } from 'firebase/database';
import { getFirebaseAuth, getFirebaseDatabase } from '../lib/firebase';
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
      () => {
        setStatuses(null);
        setError('Payment statuses are currently unavailable.');
      },
    );
  }, []);
  return { statuses, error };
}
// The public board never subscribes to the private ledger.
export function useWeeklyLedger(enabled: boolean) {
  const [ledger, setLedger] = useState<Ledger | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!enabled || !db) return;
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
  }, [enabled]);
  async function change(mutate: (current: Ledger) => Ledger) {
    const db = getFirebaseDatabase();
    if (!enabled || !db || !ledger)
      throw Error('The payment ledger is still loading.');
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
  async function removePlayer(
    id: string,
    request: RemovalRequest,
    choice: RemovalChoice,
  ) {
    const db = getFirebaseDatabase();
    const user = getFirebaseAuth()?.currentUser;
    if (!enabled || !db || !ledger || !user)
      throw Error('Open the weekly management workspace to remove a player.');
    const patch = rosterRemovalPatch(
      id,
      request,
      choice,
      crypto.randomUUID(),
      Date.now(),
    );
    await saveRosterRemoval(
      new URL('.json', ref(db).toString()),
      user.getIdToken(),
      patch,
    );
  }
  return {
    waitingForLedger: enabled && !!getFirebaseDatabase() && ledger === null,
    ledger: enabled ? ledger : null,
    error: enabled ? error : '',
    change,
    removePlayer,
  };
}
