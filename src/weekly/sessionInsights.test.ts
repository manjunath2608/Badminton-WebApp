import { describe, expect, it } from 'vitest';
import {
  sessionInsights,
  fourWeekWindow,
  activeWindow,
  rankPlayers,
} from './sessionInsights';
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
  it('uses 28 Stockholm calendar days across a clock change, with no last-20 cap', () => {
    const clock = Date.parse('2026-03-29T22:30:00Z');
    expect(fourWeekWindow(clock)).toEqual({
      start: '2026-03-03',
      end: '2026-03-30',
    });
    const inside = Object.fromEntries(
      Array.from({ length: 22 }, (_, i) => [
        's' + i,
        {
          ...base,
          startsAt: '2026-03-' + String(3 + i).padStart(2, '0') + 'T18:00',
          archived: i === 0,
        },
      ]),
    );
    const data = sessionInsights(
      {
        ...inside,
        before: { ...base, startsAt: '2026-03-02T18:00' },
        ongoing: { ...base, startsAt: '2026-03-30T00:00' },
        cancelled: { ...base, startsAt: '2026-03-28T10:00', cancelled: true },
        future: { ...base, startsAt: '2026-04-04T10:00' },
      },
      clock,
      'fourWeeks',
    );
    expect(data.sessions).toBe(22);
    expect(data.ranked.map((p) => [p.name, p.games.length])).toEqual([
      ['Ada', 22],
      ['BO', 22],
    ]);
    expect(
      rankPlayers(data.games, 'waiting').map((p) => [p.name, p.games.length]),
    ).toEqual([['Cara', 22]]);
    expect(data.weeks.flatMap((w) => w.games)).toEqual(data.games);
    expect(data.venues[0].games).toEqual(data.games);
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

describe('active player windows', () => {
  it('clamps shorter months and leap days using Stockholm local dates', () => {
    const may = Date.parse('2024-05-30T22:15Z');
    expect(activeWindow(may, 3)).toEqual({ start: '2024-02-29', end: '2024-05-31' });
    expect(activeWindow(may, 6)).toEqual({ start: '2023-11-30', end: '2024-05-31' });
    expect(activeWindow(Date.parse('2024-02-29T12:00Z'), 12)).toEqual({
      start: '2023-02-28', end: '2024-02-29',
    });
  });

  it('includes completed rosters on each boundary without counting waitlists or sessions outside the window', () => {
    const sessions = {
      oldest: { ...base, startsAt: '2025-11-27T20:00' },
      annual: { ...base, startsAt: '2025-11-28T10:00', archived: true },
      halfYear: { ...base, startsAt: '2026-05-28T10:00' },
      quarter: { ...base, startsAt: '2026-08-28T10:00' },
      recent: base,
      cancelled: { ...base, cancelled: true },
      ongoing: { ...base, startsAt: '2026-11-28T10:00' },
    };
    for (const [period, count] of [[3, 2], [6, 3], [12, 4]] as const) {
      const data = sessionInsights(sessions, now, period);
      expect(data.sessions).toBe(count);
      expect(data.ranked.map(p => [p.name, p.games.length])).toEqual([['Ada', count], ['BO', count]]);
    }
  });
});
