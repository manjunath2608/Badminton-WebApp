import { normalizeName, sessionDate, tiers, type Stats } from './club';
import { playersPerCourt } from './courts';
import type { Session } from './schedule';

export const groupingLabels = {
  similar: 'Similar skill levels',
  mixed: 'Mixed skill levels',
  roster: 'Roster order',
} as const;
export type Grouping = keyof typeof groupingLabels;
export type CourtGroup = { court: number; players: string[] };

export function draftLineup(
  names: string[],
  courts: number[],
  directory: Stats['directory'],
  mode: Grouping,
): CourtGroup[] {
  if (!courts.length || names.length > courts.length * playersPerCourt)
    throw Error('The roster exceeds the booked court capacity.');
  const groups = courts.map((court) => ({ court, players: [] as string[] }));
  const order = [...names];
  if (mode !== 'roster') {
    const levels = new Map(
      directory.map((p) => [
        normalizeName(p.name),
        tiers.findIndex((t) => t.code === p.tier),
      ]),
    );
    const level = (n: string) => {
      const rank = levels.get(normalizeName(n)) ?? -1;
      return rank < 0 ? tiers.length : rank;
    };
    order.sort((a, b) => level(a) - level(b));
  }
  if (mode === 'mixed') {
    order.forEach((name, i) => {
      const position = i % groups.length;
      const index =
        Math.floor(i / groups.length) % 2 === 0
          ? position
          : groups.length - 1 - position;
      groups[index].players.push(name);
    });
  } else {
    let start = 0;
    groups.forEach((group, i) => {
      const size =
        Math.floor(order.length / groups.length) +
        (i < order.length % groups.length ? 1 : 0);
      group.players = order.slice(start, start + size);
      start += size;
    });
  }
  return groups;
}

// Only restore manual edits if every rostered player is still assigned exactly once.
export function validLineup(
  value: unknown,
  courts: number[],
  roster: string[],
): value is CourtGroup[] {
  if (!Array.isArray(value) || value.length !== courts.length) return false;
  const remaining = new Set(roster);
  return (
    value.every(
      (g, i) =>
        g?.court === courts[i] &&
        Array.isArray(g.players) &&
        g.players.length <= playersPerCourt &&
        g.players.every(
          (n: unknown) => typeof n === 'string' && remaining.delete(n),
        ),
    ) && remaining.size === 0
  );
}

export interface VenueLineup {
  session: Session;
  groups: CourtGroup[];
  code: string;
}

export function lineupMessage(lineups: VenueLineup[]) {
  const day = sessionDate(lineups[0].session, { weekday: 'long' });
  const title =
    day +
    (lineups.length === 1 ? '’s lineup is ready!' : '’s lineups are ready!');
  const blocks = lineups.map(({ session, groups, code }) => {
    const venue =
      session.venue.trim().toLowerCase() === 'frescati'
        ? 'Frescati rackethall'
        : session.venue;
    const heading = '*' + venue + ' · ' + session.startsAt.slice(11, 16) + '*';
    const courts =
      (groups.length === 1 ? 'Court ' : 'Courts ') +
      groups.map((g) => g.court).join(', ');
    return [
      [heading, courts, 'Entrance code: ' + code].join('\n'),
      ...groups.map(
        (g) =>
          '*Court ' +
          g.court +
          ':*\n' +
          (g.players.join(', ') || 'No players assigned'),
      ),
    ].join('\n\n');
  });
  return [title, ...blocks].join('\n\n');
}

export function isDayBefore(startsAt: string, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Stockholm',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return (
    Date.parse(startsAt.slice(0, 10) + 'T00:00:00Z') -
      Date.parse(today + 'T00:00:00Z') ===
    86400000
  );
}
