import { describe, expect, it } from 'vitest';
import { unfinishedSessions } from './unfinished';
import type { Session } from './schedule';
import { playerKey } from './club';

const base: Session = {
  venue: 'Frescati',
  startsAt: '2026-12-20 10:00',
  duration: '2 hrs',
  courts: '6,7,8',
  players: 'Asha, Bo',
  notes: '',
  revision: 1,
  cancelled: false,
};
const now = new Date('2027-01-01T12:00:00').getTime();
const paidLedger = {
  payments: {
    pastPaid: {
[playerKey('Asha')]: { name: 'Asha', status: 'paid' as const, method: 'external' as const, amount: 10000, at: 1 },
[playerKey('Bo')]: { name: 'Bo', status: 'paid' as const, method: 'external' as const, amount: 10000, at: 1 },
    },
  },
};

describe('unfinishedSessions', () => {
  it('includes unpaid (any date) and past sessions missing shuttles', () => {
    const entries: [string, Session][] = [
      ['pastPaid', base],
      ['pastUnpaid', { ...base, startsAt: '2026-12-27 10:00' }],
      ['futureUnpaid', { ...base, startsAt: '2027-01-10 10:00' }],
      ['futurePaid', { ...base, startsAt: '2027-01-17 10:00' }],
      ['archivedUnpaid', { ...base, archived: true }],
      ['cancelledUnpaid', { ...base, cancelled: true }],
    ];
    const ledger = {
      payments: {
        ...paidLedger.payments,
        futurePaid: paidLedger.payments.pastPaid,
      },
    };
    const { items, info } = unfinishedSessions(
      entries,
      ledger,
      { pastUnpaid: 6, futureUnpaid: 0 },
      now,
    );
    const ids = items.map(([id]) => id);
    // pastPaid: paid but no shuttle count logged -> unfinished.
    // futurePaid: paid, upcoming -> shuttle rule does not apply.
    expect(ids).toEqual(['futureUnpaid', 'pastUnpaid', 'pastPaid']);
    expect(info.pastUnpaid).toEqual({ unpaidCount: 2, owedOre: 20000, shuttlesMissing: false });
    expect(info.pastPaid.shuttlesMissing).toBe(true);
    expect(info.futureUnpaid.shuttlesMissing).toBe(false);
  });

  it('empty when everything is paid and shuttles logged', () => {
    const { items } = unfinishedSessions(
      [['pastPaid', base]],
      paidLedger,
      { pastPaid: 8 },
      now,
    );
    expect(items).toEqual([]);
  });
});
