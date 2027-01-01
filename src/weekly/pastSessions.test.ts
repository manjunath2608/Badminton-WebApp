import { describe, expect, it } from 'vitest';
import { monthLabel, pastMonthOptions, sessionMonth } from './pastSessions';
import type { Session } from './schedule';

const session = (patch: Partial<Session>): Session => ({
  venue: 'Frescati',
  startsAt: '2026-12-27T10:00',
  duration: '2hrs',
  courts: '6,7,8',
  notes: '',
  cancelled: false,
  revision: 1,
  players: 'Ada, Bo',
  ...patch,
});

const items: [string, Session][] = [
  ['dec-frescati', session({})],
  ['dec-sundbyberg', session({ venue: 'Sundbyberg', startsAt: '2026-12-20T10:00', players: 'Cal' })],
  ['nov-sollentuna', session({ venue: 'Sollentuna', startsAt: '2026-11-29T10:00', players: 'Ada, Dee' })],
  ['dec-2025', session({ startsAt: '2025-12-14T10:00', players: 'Eli' })],
];

describe('past session month filter', () => {
  it('lists months present in the data, newest first, with counts', () => {
    expect(pastMonthOptions(items)).toEqual([
      { value: '2026-12', label: 'December 2026', count: 2 },
      { value: '2026-11', label: 'November 2026', count: 1 },
      { value: '2025-12', label: 'December 2025', count: 1 },
    ]);
    expect(monthLabel('2026-01')).toBe('January 2026');
    expect(sessionMonth(items[0][1])).toBe('2026-12');
  });
});
