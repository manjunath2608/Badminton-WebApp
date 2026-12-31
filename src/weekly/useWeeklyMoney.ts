import {
  saveRosterRemoval,
  rosterRemovalPatch,
  type RemovalChoice,
  type RemovalRequest,
} from './rosterRemoval';
import { useEffect, useState } from 'react';
import { onValue, ref, runTransaction } from 'firebase/database';
import { getFirebaseAuth, getFirebaseDatabase } from '../lib/firebase';
import { publicBalances, type PublicBalances, type Ledger, type StatusMap } from './finance';
import { publicCancellations, type PublicCancellations } from './cancellations';

type MoneyBook = { ledger?: Ledger; statuses?: StatusMap; balances?: PublicBalances; cancellations?: PublicCancellations };

// A manager using an older app can still write a book without the projection.
// Recheck inside the transaction so a concurrent payment always wins.
function sameProjection<T extends Record<string, object>>(next: T, published: T | undefined) {
  const keys = Object.keys(next);
  return keys.length === Object.keys(published ?? {}).length && keys.every(key =>
    JSON.stringify(next[key]) === JSON.stringify(published?.[key])
  );
}
function reconcileBalances(book: MoneyBook | null) {
  if (!book?.ledger) return;
  const balances = publicBalances(book.ledger);
  const cancellations = publicCancellations(book.ledger.history);
  if (sameProjection(balances, book.balances) && sameProjection(cancellations, book.cancellations)) return;
  return { ...book, balances, cancellations };
}
function balancesStale(book: MoneyBook | null) {
  return !!book?.ledger && !sameProjection(publicBalances(book.ledger), book.balances);
}

export function useWeeklyStatuses(initial?: StatusMap, enabled = true) {
  const [statuses, setStatuses] = useState<StatusMap | null>(() =>
    initial ?? (getFirebaseDatabase() ? null : {}),
  );
  const [error, setError] = useState('');
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!db || !enabled) return;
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
  }, [enabled]);
  return enabled ? { statuses, error } : { statuses: {}, error: '' };
}
// The public board never subscribes to the private ledger.
export function useWeeklyLedger(enabled: boolean, initial?: Ledger) {
  const [ledger, setLedger] = useState<Ledger | null>(enabled && initial ? initial : null),
    [error, setError] = useState('');
  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!enabled || !db) return;
    return onValue(
      ref(db, 'weeklyMoney'),
      (s) => {
        const current = s.val() as MoneyBook | null;
        setLedger(current?.ledger ?? {});
        setError('');
        if (reconcileBalances(current)) {
          const stale = balancesStale(current);
          void runTransaction(ref(db, 'weeklyMoney'), reconcileBalances, { applyLocally: false })
            .catch(() => {
              // A cancellations-only refresh can fail until the updated
              // database rules are deployed; payments must not be blocked.
              if (stale) setError('Could not refresh public balances.');
            });
        }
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
        return {
          ledger: next,
          statuses,
          balances: publicBalances(next),
          ...(book?.cancellations
            ? { cancellations: publicCancellations(next.history) }
            : {}),
        };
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
