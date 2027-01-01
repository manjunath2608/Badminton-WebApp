import {
  saveRosterRemoval,
  rosterRemovalPatch,
  type RemovalChoice,
  type RemovalRequest,
} from './rosterRemoval';
import { useEffect, useRef, useState } from 'react';
import { onValue, ref, runTransaction, update } from 'firebase/database';
import { getFirebaseAuth, getFirebaseDatabase } from '../lib/firebase';
import { publicBalances, type PublicBalances, type Ledger, type StatusMap } from './finance';
import { publicCancellations, type PublicCancellations } from './cancellations';

type MoneyBook = { ledger?: Ledger; statuses?: StatusMap; balances?: PublicBalances; cancellations?: PublicCancellations };

// A manager using an older app can still write a book without the projection.
// Firebase returns children in key order ({amount, name}), while the code
// builds {name, amount}; comparing JSON.stringify directly therefore always
// looked stale and rewrote the whole book on every snapshot, revalidating
// the entire ledger/statuses and failing on any legacy entry. Compare
// canonically (sorted keys) and publish only the projection nodes.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.keys(value).sort().map(key =>
      `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
export function sameProjection<T extends Record<string, object>>(next: T, published: T | undefined) {
  return canonical(next) === canonical(published ?? {});
}
/** Multi-path patch for the public projections, or null when up to date. */
export function projectionPatch(book: MoneyBook | null) {
  if (!book?.ledger) return null;
  const balances = publicBalances(book.ledger);
  const cancellations = publicCancellations(book.ledger.history);
  if (sameProjection(balances, book.balances) && sameProjection(cancellations, book.cancellations))
    return null;
  // Empty projections delete the node; rules require hasChildren() when present.
  return {
    balances: Object.keys(balances).length ? balances : null,
    cancellations: Object.keys(cancellations).length ? cancellations : null,
  };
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
  const latestBook = useRef<MoneyBook | null>(null);
  const attempted = useRef('');
  const inFlight = useRef(false);

  async function publish(book: MoneyBook | null, force = false) {
    const db = getFirebaseDatabase();
    const patch = projectionPatch(book);
    if (!db || !patch) {
      if (!patch) setError('');
      return;
    }
    const signature = canonical(patch);
    if (inFlight.current || (!force && attempted.current === signature)) return;
    attempted.current = signature;
    inFlight.current = true;
    try {
      // Only the projection nodes: a stale overwrite self-heals on the next
      // snapshot, and legacy ledger/statuses entries are not revalidated.
      await update(ref(db, 'weeklyMoney'), patch);
      setError('');
    } catch (err) {
      // A cancellations-only refresh can fail until the updated database
      // rules are deployed; payments must not be blocked.
      if (balancesStale(book)) {
        const reason = err instanceof Error ? err.message : String(err);
        setError(`Could not refresh public balances (${reason}).`);
      }
    } finally {
      inFlight.current = false;
    }
  }

  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!enabled || !db) return;
    return onValue(
      ref(db, 'weeklyMoney'),
      (s) => {
        const current = s.val() as MoneyBook | null;
        latestBook.current = current;
        setLedger(current?.ledger ?? {});
        void publish(current);
      },
      () => {
        setLedger(null);
        setError('The payment ledger is unavailable.');
      },
    );
    // publish is stable enough for this subscription; latestBook carries state.
  }, [enabled]);

  /** Retry publishing the public projections from the latest snapshot. */
  async function retry() {
    await publish(latestBook.current, true);
  }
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
    retry,
  };
}
