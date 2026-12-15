import { describe, expect, it } from 'vitest';
import {
  changeRoster,
  clubStats,
  nextWeekBookings,
  playerKey,
  recentActivity,
  sessionTimes,
} from './club';
import {
  amountInOre,
  paymentRows,
  playerBalances,
  publicBalances,
  recordPayment,
  updateCredit,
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
    ]).toEqual([1, 2, 2, 2]);
    expect(() =>
      changeRoster({ ...session, courts: '', capacity: 2 }, 'C', 'add'),
    ).toThrow('full');
    expect(
      changeRoster({ ...session, players: 'A', waitlist: 'C' }, 'C', 'promote'),
    ).toMatchObject({ players: 'A, C', waitlist: '' });
  });
  it('counts unpaid and paid roster names for upcoming and ongoing games while retaining the completed window', () => {
    const future = {
      ...session,
      startsAt: '2026-12-01T10:00',
      players: 'A, C, c',
      waitlist: 'Wait',
    };
    const ongoing = { ...future, startsAt: '2026-11-29T10:00', players: 'B' };
    const all = {
      past: session,
      future,
      ongoing,
      empty: { ...future, players: '' },
      cancelled: { ...future, cancelled: true },
      archived: { ...future, archived: true },
    };
    const now = Date.parse('2026-11-29T10:00:00Z');
    const result = recentActivity(all, {}, now, true);
    expect([result.completedCount, result.upcomingCount]).toEqual([1, 2]);
    expect(result.ranked.map((p) => [p.name, p.sessions])).toEqual([
      ['A', 2],
      ['B', 2],
      ['C', 1],
    ]);
    expect(
      recentActivity(all, {}, now, false).ranked.map((p) => p.sessions),
    ).toEqual([1, 1]);
  });
  it('rolls over at 20 finished sessions across venues, including archived rosters', () => {
    const days = Object.fromEntries(
      Array.from({ length: 22 }, (_, i) => {
        const day = String(i + 1).padStart(2, '0');
        return [
          day,
          {
            ...session,
            startsAt: '2026-11-' + day + 'T10:00',
            venue: i % 2 ? 'Sollentuna' : 'Frescati',
            players: i === 0 ? 'Old' : 'Ada, ADA',
            archived: i === 1,
            waitlist: 'Waiting',
          },
        ];
      }),
    );
    const sessions = {
      ...days,
      cancelled: { ...session, startsAt: '2026-11-20T11:00', cancelled: true },
      later: { ...session, startsAt: '2026-11-22T20:00' },
    };
    const before = recentActivity(
      sessions,
      {},
      Date.parse('2026-11-22T10:59:59Z'),
    );
    expect(before.window.map(([id]) => id)).toEqual(
      Object.keys(days).sort().slice(1, 21).reverse(),
    );
    expect(
      before.ranked.map((p) => [p.name.toLowerCase(), p.sessions]),
    ).toEqual([['ada', 20]]);
    const after = recentActivity(
      sessions,
      {},
      Date.parse('2026-11-22T11:00:00Z'),
    );
    expect(after.window[0][0]).toBe('22');
    expect(after.window.at(-1)?.[0]).toBe('03');
  });
  it('shows the actual sample size, counting simultaneous bookings and empty rosters separately', () => {
    const at = Date.parse('2026-11-23T12:00Z');
    const short = recentActivity(
      { a: session, b: { ...session, venue: 'Other', players: '' } },
      {},
      at,
    );
    expect(short.window).toHaveLength(2);
    expect(short.ranked.map((p) => p.sessions)).toEqual([1, 1]);
    expect(recentActivity({}, {}, at).window).toEqual([]);
    expect(sessionTimes({ ...session, duration: '1h 30min' })?.end).toBe(
      Date.parse('2026-11-22T10:30:00Z'),
    );
    expect(
      sessionTimes({
        ...session,
        startsAt: '2026-07-22T10:00',
        duration: '90 min',
      })?.end,
    ).toBe(Date.parse('2026-07-22T09:30:00Z'));
  });
  it('repeats the latest calendar week with empty rosters and preserves concurrent venues', () => {
    const a = {
      ...session,
      courts: '6-8',
      startsAt: '2026-12-27T10:00',
      capacity: 19,
    };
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
  it('corrects the available balance after a session charge and preserves the original entries', () => {
    const opening = updateCredit(
      {},
      'A',
      '300',
      'topup',
      0,
      'Opening',
      'first',
      1,
    );
    const paid = recordPayment(
      opening,
      's',
      'A',
      'prepaid',
      undefined,
      2,
      session,
      10000,
    );
    expect(() =>
      updateCredit(paid, 'A', '150', 'balance', 30000, '', 'wrong', 3),
    ).toThrow('balance changed');
    const adjusted = updateCredit(
      paid,
      'A',
      '150',
      'balance',
      20000,
      'Correction',
      'adjust',
      3,
    );
    expect(adjusted.credits?.first).toEqual(opening.credits?.first);
    expect(adjusted.credits?.adjust).toMatchObject({
      kind: 'adjustment',
      amount: -5000,
      note: 'Correction',
    });
    const zero = updateCredit(
      adjusted,
      'A',
      '0',
      'balance',
      15000,
      '',
      'zero',
      4,
    );
    expect(publicBalances(zero)[playerKey('A')]).toBeUndefined();
    expect(playerBalances(zero)[playerKey('A')].amount).toBe(0);
    expect(zero.payments?.s).toEqual(paid.payments?.s);
    const restored = recordPayment(
      zero,
      's',
      'A',
      'unpaid',
      paid.payments?.s[playerKey('A')],
      5,
      session,
    );
    expect(playerBalances(restored)[playerKey('A')].amount).toBe(10000);
    expect(() =>
      recordPayment(
        opening,
        's',
        'A',
        'prepaid',
        undefined,
        6,
        { ...session, cancelled: true },
        10000,
      ),
    ).toThrow('open session');
    expect(() =>
      recordPayment(opening, 's', 'C', 'prepaid', undefined, 6, session, 10000),
    ).toThrow('roster');
    expect(() =>
      recordPayment(
        { ...opening, fees: { s: 12000 } },
        's',
        'A',
        'prepaid',
        undefined,
        6,
        session,
        10000,
      ),
    ).toThrow('fee changed');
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
    expect(publicBalances(paid)).toEqual({});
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
    expect(publicBalances(refund)).toEqual({ [playerKey('A')]: { name: 'A', amount: 10000 } });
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
