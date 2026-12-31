import { sessionDate } from './club';
import type { Session } from './schedule';

export type PastSessionFilter = {
  month: string; // 'YYYY-MM', or '' for all months
  venue: string; // venue display name, or '' for all venues
  query: string;
};

export const emptyPastFilter: PastSessionFilter = {
  month: '',
  venue: '',
  query: '',
};

/** Sessions store naive Stockholm wall-clock starts, so the month is a slice. */
export function sessionMonth(session: Session) {
  return session.startsAt.slice(0, 7);
}

export function monthLabel(month: string) {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value - 1, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Month choices present in the data, newest first, with session counts. */
export function pastMonthOptions(items: [string, Session][]) {
  const counts = new Map<string, number>();
  for (const [, session] of items) {
    const month = sessionMonth(session);
    counts.set(month, (counts.get(month) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([value, count]) => ({ value, label: monthLabel(value), count }));
}

export function pastVenueOptions(items: [string, Session][]) {
  return [...new Set(items.map(([, session]) => session.venue))].sort();
}

export function filterPastSessions(
  items: [string, Session][],
  filter: PastSessionFilter,
) {
  const term = filter.query.trim().toLocaleLowerCase('sv');
  return items.filter(([, session]) => {
    if (filter.month && sessionMonth(session) !== filter.month) return false;
    if (filter.venue && session.venue !== filter.venue) return false;
    if (!term) return true;
    const date = sessionDate(session, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return [
      session.venue,
      session.startsAt,
      date,
      monthLabel(sessionMonth(session)),
      session.players,
      session.waitlist ?? '',
    ].some((value) => value.toLocaleLowerCase('sv').includes(term));
  });
}
