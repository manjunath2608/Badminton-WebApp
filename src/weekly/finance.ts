import type { CancellationReason } from './cancellations';
import type { RemovalChoice } from './rosterRemoval';
import { checkName, playerKey } from './club';
import { playerNames, type Session } from './schedule';

export interface Payment {
  name: string;
  status: 'paid' | 'unpaid';
  method: 'sheet' | 'external' | 'prepaid';
  amount?: number;
  at?: number;
}
export interface Credit {
  kind?: 'adjustment';
  name: string;
  amount: number;
  at: number;
  note: string;
}
export type StatusMap = Record<string, Record<string, 'paid' | 'unpaid'>>;
export function rosterPaymentStatus(
  id: string,
  session: Session,
  name: string,
  statuses: StatusMap | null,
  payments?: Record<string, Payment> | null,
) {
  const key = playerKey(name);
  const recorded = payments?.[key]?.status ?? statuses?.[id]?.[key];
  if (recorded) return recorded;
  if (!statuses) return 'review';
  const imported =
    id.startsWith('sheet-') &&
    !Object.values(session.signups ?? {}).some(
      (entry) => playerKey(entry.name) === key,
    );
  return imported ? 'review' : 'unpaid';
}
export const sessionFee = (id: string, session: Session, ledger: Ledger) =>
  ledger.fees?.[id] ??
  (/^2\s*(h|hr|hrs|hours?)$/i.test(session.duration.trim())
    ? 10000
    : undefined);
export interface Ledger {
  fees?: Record<string, number>;
  payments?: Record<string, Record<string, Payment>>;
  credits?: Record<string, Credit>;
  history?: Record<
    string,
    {
      sessionId: string;
      name: string;
      removal?: RemovalChoice;
      cancelReason?: CancellationReason;
      sessionStart?: number;
      cancelledAt?: number;
      venue?: string;
      priorAt?: number;
      priorAmount?: number;
      action: 'payment' | 'reversal' | 'unpaid';
      method: Payment['method'];
      amount: number;
      at: number;
    }
  >;
}
export const money = (ore: number) =>
  new Intl.NumberFormat('sv-SE', {
    style: 'currency',
    currency: 'SEK',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(ore / 100);
export function amountInOre(input: string) {
  if (!/^\d{1,6}([.,]\d{1,2})?$/.test(input.trim()))
    throw Error('Enter an amount in SEK with up to two decimal places.');
  return Math.round(Number(input.replace(',', '.')) * 100);
}
export function playerBalances(ledger: Ledger) {
  const balances: Record<string, { name: string; amount: number }> = {};
  const add = (name: string, amount: number) => {
    const key = playerKey(name);
    balances[key] = { name, amount: (balances[key]?.amount ?? 0) + amount };
  };
  Object.values(ledger.credits ?? {}).forEach((c) => add(c.name, c.amount));
  Object.values(ledger.payments ?? {}).forEach((rows) =>
    Object.values(rows).forEach((p) => {
      if (p.status === 'paid' && p.method === 'prepaid')
        add(p.name, -(p.amount ?? 0));
    }),
  );
  return balances;
}
// Public balance projection. Credit notes and individual charges belong
// only to the management ledger; cancellation counts publish separately
// (see publicCancellations) without any payment details.
export type PublicBalances = Record<string, { name: string; amount: number }>;
export function publicBalances(ledger: Ledger): PublicBalances {
  return Object.fromEntries(
    Object.entries(playerBalances(ledger)).filter(([, account]) => account.amount > 0),
  );
}

// Store corrections as a new signed entry so the original deposit and charges remain visible.
export function updateCredit(
  ledger: Ledger,
  name: string,
  input: string,
  mode: 'topup' | 'balance',
  expectedBalance: number,
  note: string,
  id: string,
  at: number,
): Ledger {
  const who = checkName(name);
  const current = playerBalances(ledger)[playerKey(who)]?.amount ?? 0;
  const value = amountInOre(input);
  if (mode === 'balance' && current !== expectedBalance)
    throw Error(
      'The balance changed. Reopen Set balance to review the current amount.',
    );
  const delta = mode === 'balance' ? value - current : value;
  if (!delta)
    throw Error(
      mode === 'balance'
        ? 'Enter a different balance.'
        : 'Enter a positive top-up.',
    );
  const entry: Credit = {
    name: who,
    at,
    amount: delta,
    note: note.trim() || (mode === 'balance' ? 'Balance correction' : 'Top-up'),
    ...(mode === 'balance' ? { kind: 'adjustment' as const } : {}),
  };
  return { ...ledger, credits: { ...ledger.credits, [id]: entry } };
}

// A ledger can retain old payments after a roster edit or import. Only the
// current roster earns session revenue. Keep unmatched payments for review.
export function sessionPayments(id: string, session: Session, ledger: Ledger) {
  const payments = ledger.payments?.[id] ?? {};
  const names = new Map(
    playerNames(session.players).map((name) => [playerKey(name), name]),
  );
  const roster = new Set(names.keys());
  for (const [key, payment] of Object.entries(payments))
    if (!roster.has(key) && payment.status === 'paid') names.set(key, payment.name);
  const rows = [...names].map(([key, name]) => {
    const payment = Object.hasOwn(payments, key) ? payments[key] : undefined;
    const imported =
      id.startsWith('sheet-') &&
      !Object.values(session.signups ?? {}).some(
        (s) => playerKey(s.name) === key,
      );
    return {
      key,
      name,
      payment,
      active: roster.has(key),
      status: payment?.status ?? (imported ? 'review' as const : 'unpaid' as const),
    };
  });
  return { rows, roster: rows.filter(row => row.active), excluded: rows.filter(row => !row.active) };
}
export function paymentRows(id: string, session: Session, ledger: Ledger) {
  return sessionPayments(id, session, ledger).roster;
}
export function recordPayment(
  ledger: Ledger,
  id: string,
  name: string,
  method: 'external' | 'prepaid' | 'unpaid',
  expected: Payment | undefined,
  at: number,
  session: Session,
  expectedFee?: number,
): Ledger {
  const key = playerKey(name),
    before = ledger.payments?.[id]?.[key];
  if (
    before?.status !== expected?.status ||
    before?.at !== expected?.at ||
    before?.method !== expected?.method
  )
    throw Error(
      'The payment changed. Check its latest status before trying again.',
    );
  if (before?.status === 'paid' && method !== 'unpaid')
    throw Error('This player is already marked paid.');
  const fee = sessionFee(id, session, ledger);
  if (
    method === 'prepaid' &&
    (session.cancelled ||
      session.archived ||
      !playerNames(session.players).some((n) => playerKey(n) === key))
  )
    throw Error('Choose an open session where the player is on the roster.');
  if (method !== 'unpaid' && expectedFee !== undefined && fee !== expectedFee)
    throw Error('The session fee changed. Review the new fee and try again.');
  if (method !== 'unpaid' && fee === undefined)
    throw Error('Set the session fee first.');
  if (
    method === 'prepaid' &&
    (playerBalances(ledger)[key]?.amount ?? 0) < (fee ?? 0)
  )
    throw Error('The prepaid balance is too low.');
  const payment: Payment =
    method === 'unpaid'
      ? { name, status: 'unpaid', method: 'external', at }
      : { name, status: 'paid', amount: fee!, method, at };
  const action =
    method !== 'unpaid'
      ? 'payment'
      : before?.status === 'paid'
        ? 'reversal'
        : 'unpaid';
  const entry = {
    sessionId: id,
    name,
    action,
    method: action === 'reversal' ? before!.method : payment.method,
    amount:
      action === 'reversal' ? (before?.amount ?? 0) : (payment.amount ?? 0),
    at,
  } as const;
  return {
    ...ledger,
    history: { ...ledger.history, [crypto.randomUUID()]: entry },
    payments: {
      ...ledger.payments,
      [id]: { ...ledger.payments?.[id], [key]: payment },
    },
  };
}
