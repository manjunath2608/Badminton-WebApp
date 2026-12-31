import { describe, expect, it } from 'vitest';
import {
  emptyPastFilter,
  filterPastSessions,
  monthLabel,
  pastMonthOptions,
  pastVenueOptions,
} from './pastSessions';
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

describe('past session filters', () => {
  it('lists months present in the data, newest first, with counts', () => {
    expect(pastMonthOptions(items)).toEqual([
      { value: '2026-12', label: 'December 2026', count: 2 },
      { value: '2026-11', label: 'November 2026', count: 1 },
      { value: '2025-12', label: 'December 2025', count: 1 },
    ]);
    expect(monthLabel('2026-01')).toBe('January 2026');
    expect(pastVenueOptions(items)).toEqual(['Frescati', 'Sollentuna', 'Sundbyberg']);
  });

  it('filters by month, venue and player search together', () => {
    expect(filterPastSessions(items, emptyPastFilter)).toHaveLength(4);
    expect(
      filterPastSessions(items, { ...emptyPastFilter, month: '2026-12' }).map(([id]) => id),
    ).toEqual(['dec-frescati', 'dec-sundbyberg']);
    expect(
      filterPastSessions(items, { ...emptyPastFilter, venue: 'Sundbyberg' }).map(([id]) => id),
    ).toEqual(['dec-sundbyberg']);
    expect(
      filterPastSessions(items, { ...emptyPastFilter, query: 'dee' }).map(([id]) => id),
    ).toEqual(['nov-sollentuna']);
    expect(
      filterPastSessions(items, { month: '2026-12', venue: 'Frescati', query: 'ada' }).map(
        ([id]) => id,
      ),
    ).toEqual(['dec-frescati']);
    expect(
      filterPastSessions(items, { ...emptyPastFilter, query: 'december 2025' }).map(([id]) => id),
    ).toEqual(['dec-2025']);
    expect(filterPastSessions(items, { ...emptyPastFilter, month: '2026-10' })).toEqual([]);
  });
});
