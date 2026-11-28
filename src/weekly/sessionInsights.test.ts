import { describe, expect, it } from 'vitest';
import { sessionInsights } from './sessionInsights';
import type { Session } from './schedule';

const now = Date.parse('2026-11-28T09:00:00Z');
const base: Session = {
  startsAt: '2026-11-22T10:00',
  duration: '2hrs',
  venue: 'Frescati',
  courts: '6,7',
  players: 'Ada, BO, Ada',
  waitlist: 'Cara, bo, Cara',
  notes: '',
  revision: 1,
  cancelled: false,
};
describe('weekly session insights', () => {
  it('groups Stockholm dates by Monday and counts roster identities once per session', () => {
    const data = sessionInsights(
      {
        a: base,
        b: {
          ...base,
          startsAt: '2026-11-23T18:00',
          venue: 'Sollentuna',
          courts: '',
          players: 'ada, Dee',
          waitlist: '',
          archived: true,
        },
        c: { ...base, cancelled: true },
        future: { ...base, startsAt: '2026-11-29T10:00' },
      },
      now,
      '20',
    );
    expect(data).toMatchObject({
      sessions: 2,
      players: 3,
      signups: 4,
      waitlisted: 1,
      frequency: [2, 1, 0],
    });
    expect(data.weeks.map((w) => w.start)).toEqual([
      '2026-11-16',
      '2026-11-23',
    ]);
    expect(data.venues[0]).toMatchObject({
      capacity: 10,
      filled: 2,
      waiting: 1,
    });
    expect(data.venues[1].measured).toBe(0);
  });
  it('separates live bookings and uses only recorded capacity in utilization', () => {
    const live = {
      ...base,
      startsAt: '2026-11-28T10:00',
      courts: '',
      capacity: 1,
    };
    const data = sessionInsights(
      {
        live,
        archived: { ...live, archived: true },
        bad: { ...live, startsAt: 'invalid' },
        past: base,
      },
      now,
      'upcoming',
    );
    expect(data.sessions).toBe(1);
    expect(data.venues[0]).toMatchObject({ capacity: 1, filled: 1 });
    expect(data.signups).toBe(2);
  });
  it('limits the period after excluding cancelled and upcoming sessions', () => {
    const history = Object.fromEntries(
      Array.from({ length: 25 }, (_, i) => [
        i,
        {
          ...base,
          startsAt: '2026-11-' + String(i + 1).padStart(2, '0') + 'T10:00',
        },
      ]),
    );
    expect(sessionInsights(history, now, '8')).toMatchObject({
      sessions: 8,
      first: '2026-11-18T10:00',
      frequency: [0, 0, 2],
    });
    expect(sessionInsights(history, now, '20').sessions).toBe(20);
    expect(sessionInsights(history, now, 'past').sessions).toBe(25);
  });
});
