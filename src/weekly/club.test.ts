import { describe, expect, it } from 'vitest';
import { changeRoster, clubStats, nextWeekBookings, playerKey } from './club';
import {
  amountInOre,
  paymentRows,
  playerBalances,
  recordPayment,
  type Ledger,
} from './finance';
import type { Session } from './schedule';
const session: Session = {
  startsAt: '2026-11-22T10:00',
  venue: 'Hall',
  duration: '2hrs',
  courts: '1',
  players: 'A, B',
  notes: '',
  cancelled: false,
  revision: 1,
};
describe('weekly club board', () => {
  it('counts each signup once and excludes cancelled games and waitlists', () => {
    const stats = clubStats(
      { a: { ...session, waitlist: 'C' }, b: { ...session, cancelled: true } },
      {},
    );
    expect([
      stats.total,
      stats.slots,
      stats.average,
      stats.ranked.length,
    ]).toEqual([2, 2, 2, 2]);
    expect(() => changeRoster({ ...session, capacity: 2 }, 'C', 'add')).toThrow(
      'full',
    );
    expect(
      changeRoster({ ...session, players: 'A', waitlist: 'C' }, 'C', 'promote'),
    ).toMatchObject({ players: 'A, C', waitlist: '' });
  });
  it('repeats the latest calendar week with empty rosters and preserves concurrent venues', () => {
    const a = { ...session, startsAt: '2026-12-27T10:00', capacity: 15 };
    const copies = nextWeekBookings({
      a,
      b: { ...a, venue: 'Other' },
      old: session,
    });
    expect(copies).toHaveLength(2);
    expect(copies[0].session).toMatchObject({
      startsAt: '2027-01-03T10:00',
      players: '',
      capacity: 15,
    });
  });
  it('settles a two-hour fee once, refunds the original amount, and preserves history', () => {
    const book: Ledger = {
      credits: { one: { name: 'A', amount: 10000, at: 1, note: 'Opening' } },
    };
    const paid = recordPayment(
      book,
      's',
      'A',
      'prepaid',
      undefined,
      2,
      session,
    );
    expect(playerBalances(paid)[playerKey('A')].amount).toBe(0);
    expect(() =>
      recordPayment(paid, 's', 'A', 'prepaid', undefined, 3, session),
    ).toThrow('changed');
    expect(() =>
      recordPayment(paid, 'other', 'A', 'prepaid', undefined, 3, session),
    ).toThrow('too low');
    const refund = recordPayment(
      { ...paid, fees: { s: 20000 } },
      's',
      'A',
      'unpaid',
      paid.payments?.s[playerKey('A')],
      4,
      session,
    );
    expect(playerBalances(refund)[playerKey('A')].amount).toBe(10000);
    expect(Object.values(refund.history ?? {}).map((h) => h.action)).toEqual([
      'payment',
      'reversal',
    ]);
    expect(paymentRows('sheet-2', session, {}).map((p) => p.status)).toEqual([
      'review',
      'review',
    ]);
    expect(amountInOre('100,50')).toBe(10050);
  });
});
