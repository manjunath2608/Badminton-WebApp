import type { Session } from './schedule';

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
