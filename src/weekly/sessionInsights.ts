import { visitDay as stockholmDay } from '../utils/visitPeriods';
import { normalizeName, rosterNames, sessionTimes } from './club';
import { sessionCapacity } from './courts';
import type { Sessions } from './schedule';

export type Insights = ReturnType<typeof sessionInsights>;
export type Breakdown =
  | { kind: 'week' | 'venue'; key: string }
  | { kind: 'frequency'; band: number }
  | { kind: 'players' | 'signups' | 'waitlist' | 'repeat' };
export const frequencyLabels = ['1 session', '2–3 sessions', '4+ sessions'];
export const insightDate = (value: string, year = false) =>
  new Date(value.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });

export type ActivePeriod = 'fourWeeks' | 3 | 6 | 12;
export type InsightPeriod = '8' | '20' | 'past' | 'upcoming' | ActivePeriod;

export function fourWeekWindow(now: number) {
  const end = stockholmDay(new Date(now));
  const start = new Date(end + 'T00:00:00Z');
  start.setUTCDate(start.getUTCDate() - 27);
  return { start: start.toISOString().slice(0, 10), end };
}

// Use the same inclusive Stockholm calendar dates as cancellation statistics.
// Start at the last day of the target month if today's date doesn't exist there.
export function activeWindow(now: number, period: ActivePeriod) {
  if (period === 'fourWeeks') return fourWeekWindow(now);
  const end = stockholmDay(new Date(now));
  const [year, month, day] = end.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - period, 0));
  start.setUTCDate(Math.min(day, start.getUTCDate()));
  return { start: start.toISOString().slice(0, 10), end };
}

function mondayOf(localDate: string) {
  const monday = new Date(localDate.slice(0, 10) + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

export interface InsightGame {
  id: string;
  startsAt: string;
  venue: string;
  capacity?: number;
  roster: string[];
  waiting: string[];
}

export interface PlayerVisits {
  name: string;
  games: InsightGame[];
}

export function rankPlayers(games: InsightGame[], list: 'roster' | 'waiting') {
  const players = new Map<string, PlayerVisits>();
  for (const game of games) {
    for (const name of game[list]) {
      const key = normalizeName(name);
      const player = players.get(key) ?? { name, games: [] };
      player.games.push(game);
      players.set(key, player);
    }
  }
  return [...players.values()].sort(
    (a, b) =>
      b.games.length - a.games.length || a.name.localeCompare(b.name, 'sv'),
  );
}

export function frequencyBand(count: number) {
  return count === 1 ? 0 : count <= 3 ? 1 : 2;
}

interface WeekDemand {
  start: string;
  roster: number;
  waiting: number;
  sessions: number;
  games: InsightGame[];
}

interface VenueUsage {
  name: string;
  sessions: number;
  measured: number;
  capacity: number;
  filled: number;
  waiting: number;
  games: InsightGame[];
}

export function sessionInsights(
  sessions: Sessions,
  now: number,
  period: InsightPeriod,
) {
  const planning = period === 'upcoming';
  const from = period === 'fourWeeks' || typeof period === 'number'
    ? activeWindow(now, period).start
    : '';
  const ordered = Object.entries(sessions)
    .filter(([, s]) => {
      if (s.cancelled || (planning && s.archived) || s.startsAt < from)
        return false;
      const times = sessionTimes(s);
      return !!times && (planning ? times.end > now : times.end <= now);
    })
    .sort(
      ([, a], [, b]) =>
        a.startsAt.localeCompare(b.startsAt) ||
        a.venue.localeCompare(b.venue, 'sv'),
    );
  const selected =
    period === '8' || period === '20'
      ? ordered.slice(-Number(period))
      : ordered;
  const weeks = new Map<string, WeekDemand>();
  const venues = new Map<string, VenueUsage>();
  const games: InsightGame[] = [];
  let signups = 0,
    waitlisted = 0;
  for (const [id, session] of selected) {
    const roster = rosterNames(session.players);
    const onRoster = new Set(roster.map(normalizeName));
    const waiting = rosterNames(session.waitlist ?? '').filter(
      (n) => !onRoster.has(normalizeName(n)),
    );
    const name = session.venue.trim() || 'Unspecified venue';
    const capacity = sessionCapacity(session);
    const game = {
      id,
      startsAt: session.startsAt,
      venue: name,
      capacity,
      roster,
      waiting,
    };
    games.push(game);
    const start = mondayOf(session.startsAt);
    const week: WeekDemand = weeks.get(start) ?? {
      start,
      roster: 0,
      waiting: 0,
      sessions: 0,
      games: [],
    };
    week.roster += roster.length;
    week.waiting += waiting.length;
    week.sessions++;
    week.games.push(game);
    weeks.set(start, week);
    signups += roster.length;
    waitlisted += waiting.length;

    const key = normalizeName(name);
    const venue: VenueUsage = venues.get(key) ?? {
      name,
      sessions: 0,
      measured: 0,
      capacity: 0,
      filled: 0,
      waiting: 0,
      games: [],
    };
    venue.sessions++;
    venue.waiting += waiting.length;
    venue.games.push(game);
    if (capacity && capacity > 0) {
      venue.measured++;
      venue.capacity += capacity;
      venue.filled += Math.min(roster.length, capacity);
    }
    venues.set(key, venue);
  }
  const ranked = rankPlayers(games, 'roster');
  const frequency = [0, 0, 0];
  for (const player of ranked) frequency[frequencyBand(player.games.length)]++;
  return {
    games,
    ranked,
    sessions: games.length,
    first: games[0]?.startsAt,
    last: games.at(-1)?.startsAt,
    signups,
    waitlisted,
    players: ranked.length,
    frequency,
    weeks: [...weeks.values()],
    venues: [...venues.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'sv'),
    ),
  };
}
