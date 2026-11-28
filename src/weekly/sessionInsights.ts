import { normalizeName, rosterNames, sessionTimes } from './club';
import { sessionCapacity } from './courts';
import type { Sessions } from './schedule';

export type InsightPeriod = '8' | '20' | 'past' | 'upcoming';

function mondayOf(localDate: string) {
  const monday = new Date(localDate.slice(0, 10) + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

interface VenueUsage {
  name: string;
  sessions: number;
  measured: number;
  capacity: number;
  filled: number;
  waiting: number;
}

export function sessionInsights(
  sessions: Sessions,
  now: number,
  period: InsightPeriod,
) {
  const planning = period === 'upcoming';
  const ordered = Object.values(sessions)
    .filter((s) => {
      if (s.cancelled || (planning && s.archived)) return false;
      const times = sessionTimes(s);
      return !!times && (planning ? times.end > now : times.end <= now);
    })
    .sort(
      (a, b) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.venue.localeCompare(b.venue, 'sv'),
    );
  const selected =
    period === '8' || period === '20'
      ? ordered.slice(-Number(period))
      : ordered;
  const weeks = new Map<
    string,
    { start: string; roster: number; waiting: number; sessions: number }
  >();
  const venues = new Map<string, VenueUsage>();
  const visits = new Map<string, number>();
  let signups = 0,
    waitlisted = 0;
  for (const session of selected) {
    const roster = new Set(rosterNames(session.players).map(normalizeName));
    const waiting = rosterNames(session.waitlist ?? '').filter(
      (name) => !roster.has(normalizeName(name)),
    ).length;
    const start = mondayOf(session.startsAt);
    const week = weeks.get(start) ?? {
      start,
      roster: 0,
      waiting: 0,
      sessions: 0,
    };
    week.roster += roster.size;
    week.waiting += waiting;
    week.sessions++;
    weeks.set(start, week);
    signups += roster.size;
    waitlisted += waiting;
    for (const name of roster) visits.set(name, (visits.get(name) ?? 0) + 1);

    const name = session.venue.trim() || 'Unspecified venue';
    const key = normalizeName(name);
    const venue = venues.get(key) ?? {
      name,
      sessions: 0,
      measured: 0,
      capacity: 0,
      filled: 0,
      waiting: 0,
    };
    venue.sessions++;
    venue.waiting += waiting;
    const capacity = sessionCapacity(session);
    if (capacity && capacity > 0) {
      venue.measured++;
      venue.capacity += capacity;
      venue.filled += Math.min(roster.size, capacity);
    }
    venues.set(key, venue);
  }
  const frequency = [0, 0, 0];
  for (const count of visits.values())
    frequency[count === 1 ? 0 : count <= 3 ? 1 : 2]++;
  return {
    sessions: selected.length,
    first: selected[0]?.startsAt,
    last: selected.at(-1)?.startsAt,
    signups,
    waitlisted,
    players: visits.size,
    frequency,
    weeks: [...weeks.values()],
    venues: [...venues.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'sv'),
    ),
  };
}
