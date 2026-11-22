import { stockholmLocalToInstant } from '../utils/registrationWindow';
import { playerNames, type Session, type Sessions } from './schedule';

export const tiers = [
  { code: 'L1', name: 'Birdie Battlers' },
  { code: 'L3', name: 'Rally Masters' },
  { code: 'L5', name: 'Smashers' },
  { code: 'L7', name: 'Court Commanders' },
  { code: 'L8+', name: 'Professional Tier' },
] as const;
const tierColors = ['#397753', '#368779', '#ad7527', '#7667a5', '#b36c69', '#738078'];
export const directoryTiers = [...tiers, { code: '', name: 'Unassigned' }].map(
  (tier, i) => ({ ...tier, color: tierColors[i] }),
);
export type Member = { name: string; tier: string };
export type Members = Record<string, Member>;
export const normalizeName = (name: string) =>
  name.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('sv');
export function playerKey(name: string) {
  return Array.from(new TextEncoder().encode(normalizeName(name)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}
export function checkName(value: string) {
  const name = value.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 80 || /[,\n]/.test(value))
    throw Error('Enter one player name, up to 80 characters.');
  return name;
}
export function clubStats(sessions: Sessions, members: Members) {
  const all = Object.values(sessions);
  const active = all.filter((s) => !s.cancelled);
  const players = new Map<string, Member & { sessions: number }>();
  for (const member of Object.values(members))
    players.set(playerKey(member.name), { ...member, sessions: 0 });
  let slots = 0,
    populated = 0;
  for (const session of active) {
    const unique = new Map(
      playerNames(session.players).map((name) => [playerKey(name), name]),
    );
    if (unique.size) populated++;
    slots += unique.size;
    for (const [id, name] of unique) {
      const player = players.get(id) ?? { name, tier: '', sessions: 0 };
      player.sessions++;
      players.set(id, player);
    }
  }
  const directory = [...players.values()].sort((a, b) =>
    a.name.localeCompare(b.name, 'sv'),
  );
  const ranked = directory
    .filter((p) => p.sessions)
    .sort(
      (a, b) => b.sessions - a.sessions || a.name.localeCompare(b.name, 'sv'),
    );
  const venues = [...new Set(all.map((s) => s.venue))].sort();
  return {
    directory,
    ranked,
    slots,
    populated,
    total: all.length,
    venues,
    average: populated ? slots / populated : 0,
  };
}
export type Stats = ReturnType<typeof clubStats>;
export const stockholmDay = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(
    new Date(),
  );
export const sessionDate = (s: Session, opts: Intl.DateTimeFormatOptions) =>
  new Date(s.startsAt + ':00Z').toLocaleDateString('en-GB', {
    ...opts,
    timeZone: 'UTC',
  });

export const activityWindowSize = 20;

// Two hours is the club's standard booking and the default for legacy free-text durations.
export function sessionTimes(s: Session) {
  const start = stockholmLocalToInstant(s.startsAt);
  if (!start) return null;
  const duration =
    /^(?:(\d+(?:[.,]\d+)?)\s*(?:hours?|hrs?|h))?\s*(?:(\d+)\s*(?:minutes?|mins?|m))?$/i.exec(
      s.duration.trim(),
    );
  const minutes =
    Number((duration?.[1] ?? '0').replace(',', '.')) * 60 +
    Number(duration?.[2] ?? 0);
  return { start, end: Date.parse(start) + (minutes || 120) * 60000 };
}

export function recentActivity(
  sessions: Sessions,
  members: Members,
  now: number,
) {
  const recentSessions = Object.entries(sessions)
    .filter(
      ([, s]) => !s.cancelled && (sessionTimes(s)?.end ?? Infinity) <= now,
    )
    .sort(
      ([idA, a], [idB, b]) =>
        b.startsAt.localeCompare(a.startsAt) ||
        a.venue.localeCompare(b.venue, 'sv') ||
        idA.localeCompare(idB),
    )
    .slice(0, activityWindowSize);
  const { ranked } = clubStats(Object.fromEntries(recentSessions), members);
  return { window: recentSessions, ranked };
}
export type RecentActivity = ReturnType<typeof recentActivity>;

export function changeRoster(
  s: Session,
  rawName: string,
  action: 'add' | 'wait' | 'remove' | 'promote' | 'unwait',
) {
  const name = checkName(rawName);
  const match = (n: string) => normalizeName(n) === normalizeName(name);
  let roster = playerNames(s.players),
    queue = playerNames(s.waitlist ?? '');
  if (action === 'add' || action === 'wait' || action === 'promote') {
    if (s.cancelled) throw Error('Reopen the session before adding players.');
    if (roster.some(match) || (action !== 'promote' && queue.some(match)))
      throw Error('This player is already listed.');
    if (action === 'promote' && !queue.some(match))
      throw Error('This player is no longer on the waitlist.');
    if (action === 'wait') queue.push(name);
    else {
      if (s.capacity && roster.length >= s.capacity)
        throw Error('This session is full. Add the player to the waitlist.');
      roster.push(name);
      queue = queue.filter((n) => !match(n));
    }
  } else if (action === 'remove') roster = roster.filter((n) => !match(n));
  else queue = queue.filter((n) => !match(n));
  return { ...s, players: roster.join(', '), waitlist: queue.join(', ') };
}

export function nextWeekBookings(sessions: Sessions) {
  const ordered = Object.entries(sessions)
    .filter(([, s]) => !s.archived && !s.cancelled)
    .sort(([, a], [, b]) => b.startsAt.localeCompare(a.startsAt));
  if (!ordered.length) return [];
  const monday = new Date(ordered[0][1].startsAt.slice(0, 10) + 'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const start = monday.toISOString().slice(0, 10);
  return ordered
    .filter(([, s]) => s.startsAt >= start)
    .map(([id, s]) => {
      const date = new Date(s.startsAt + ':00Z');
      date.setUTCDate(date.getUTCDate() + 7);
      const startsAt = date.toISOString().slice(0, 16);
      const session: Session = {
        startsAt,
        venue: s.venue,
        duration: s.duration,
        courts: s.courts,
        players: '',
        notes: '',
        revision: 1,
        cancelled: false,
      };
      if (s.capacity) session.capacity = s.capacity;
      return { sourceId: id, session };
    });
}
