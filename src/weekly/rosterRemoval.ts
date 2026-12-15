import type { Cancellation } from './cancellations';
import { sessionTimes } from './sessionCalendar';
import { changeRoster, playerKey, rosterNames } from './club';
import { reviseSession, type Session } from './schedule';
import { money, type Credit, type Payment } from './finance';

export type RemovalChoice = 'swish' | 'prepaid' | 'unpaid';
export const removalCredit = 10000; // öre
export interface RemovalRequest {
  session: Session;
  name: string;
  waiting: boolean;
  cancellation?: Cancellation;
  payment?: Payment;
  refundAmount: number;
}

export function rosterRemovalPatch(
  id: string,
  request: RemovalRequest,
  choice: RemovalChoice,
  receipt: string,
  at: number,
) {
  const { session, name, waiting, payment, refundAmount } = request;
  const key = playerKey(name);
  if (
    !rosterNames((waiting ? session.waitlist : session.players) ?? '').some(
      (n) => playerKey(n) === key,
    )
  )
    throw Error('This player is no longer on the list.');
  if ((choice !== 'unpaid') !== (payment?.status === 'paid'))
    throw Error('Review the current payment before removing this player.');
  const next = reviseSession(
    changeRoster(session, name, waiting ? 'unwait' : 'remove'),
    session,
  );
  const start = sessionTimes(session)?.start;
  if (!waiting && (!start || !request.cancellation || !['player', 'admin'].includes(request.cancellation.reason))) {
    throw Error('Choose a cancellation reason and check the session start time.');
  }
  const reportedAt = request.cancellation?.reportedAt;
  if (reportedAt !== undefined && (!Number.isFinite(reportedAt) || reportedAt > at)) {
    throw Error('Choose a cancellation time in the past.');
  }
  const history = {
    sessionId: id,
    name,
    playerKey: key,
    removal: choice,
    ...(!waiting && request.cancellation && start && {
      cancelReason: request.cancellation.reason,
      sessionStart: Date.parse(start),
      cancelledAt: reportedAt ?? { '.sv': 'timestamp' },
      venue: session.venue,
    }),
    at,
    method: payment?.method ?? 'external',
    action: choice === 'unpaid' ? 'unpaid' : 'reversal',
    amount: choice === 'unpaid' ? 0 : refundAmount,
    ...(payment?.at !== undefined && { priorAt: payment.at }),
    ...(payment?.amount !== undefined && { priorAmount: payment.amount }),
  };
  const patch: Record<string, unknown> = {
    ['weeklyClub/sessions/' + id]: next,
    ['weeklyMoney/ledger/history/' + receipt]: history,
    [`weeklyMoney/ledger/payments/${id}/${key}`]: {
      name,
      at,
      method: 'external',
      status: 'unpaid',
    },
    [`weeklyMoney/statuses/${id}/${key}`]: 'unpaid',
  };
  // Only a return to credit changes the net balance. Increment on the server
  // in this same patch so a concurrent top-up is preserved.
  if (choice === 'prepaid') {
    patch[`weeklyMoney/balances/${key}/name`] = name;
    patch[`weeklyMoney/balances/${key}/amount`] = { '.sv': { increment: removalCredit } };
  }
  // Reversing a prepaid payment already releases its original debit in playerBalances.
  const released =
    payment?.status === 'paid' && payment.method === 'prepaid'
      ? (payment.amount ?? 0)
      : 0;
  const adjustment = (choice === 'prepaid' ? removalCredit : 0) - released;
  if (adjustment) {
    const entry: Credit = {
      name,
      at,
      amount: adjustment,
      kind: 'adjustment',
      note:
        (choice === 'prepaid'
          ? money(removalCredit) + ' returned to prepaid'
          : 'Manual Swish refund') +
        ' · ' +
        session.venue +
        ' · ' +
        session.startsAt.slice(0, 10),
    };
    patch['weeklyMoney/ledger/credits/' + receipt] = entry;
  }
  return patch;
}

export async function saveRosterRemoval(
  url: URL,
  token: Promise<string>,
  patch: Record<string, unknown>,
) {
  const signal = AbortSignal.timeout(15000);
  const deadline = new Promise<never>((_, reject) =>
    signal.addEventListener(
      'abort',
      () =>
        reject(Error('Save not confirmed. Check the roster before retrying.')),
      { once: true },
    ),
  );
  async function save() {
    url.searchParams.set('auth', await token);
    url.searchParams.set('print', 'silent');
    const response = await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      signal,
    });
    if (!response.ok)
      throw Error(
        'Removal was not saved. Check that you are signed in as a club admin or owner, then reopen the player to review the latest roster and payment.',
      );
  }
  await Promise.race([deadline, save()]);
}
