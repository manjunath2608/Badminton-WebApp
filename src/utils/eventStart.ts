import type { Match, Tournament } from '../types';
import { stockholmLocalToInstant } from './registrationWindow';

const STOCKHOLM_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' });

/**
 * A stored start (`startsAt` "2026-10-31T10:00:00", saved without a zone, or a bare `date`) as an
 * instant. Wall times are Stockholm time whatever zone the phone is in; a value with a zone is used as is.
 */
export function startInstantMs(tournament: Pick<Tournament, 'startsAt' | 'date'>): number | null {
  const raw = tournament.startsAt || (tournament.date ? `${tournament.date}T00:00` : '');
  if (!raw) return null;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)) {
    const ms = Date.parse(raw);
    return Number.isNaN(ms) ? null : ms;
  }
  const instant = stockholmLocalToInstant(raw.slice(0, 16));
  return instant ? Date.parse(instant) : null;
}

/** The earliest start among an event and its categories (a category can start before the event's own time). */
export function eventStartMs(tournaments: Array<Pick<Tournament, 'startsAt' | 'date'>>): number | null {
  const starts = tournaments.map(startInstantMs).filter((ms): ms is number => ms !== null);
  return starts.length > 0 ? Math.min(...starts) : null;
}

const isRealMatch = (match: Match) => !match.isBye && !!match.pair1Id && !!match.pair2Id;

/**
 * Whether the event is under way, i.e. whether anything may be shown as "live". True from the start
 * time; on the event day itself also as soon as a real match has been started (organizers often begin a
 * few minutes early). A match started before the event day (a test, a mis-tap) never makes it live.
 * Without a known start time the event counts as under way, as before.
 */
export function isEventUnderway(startMs: number | null, nowMs: number, matches: Match[]): boolean {
  if (startMs === null) return true;
  if (nowMs >= startMs) return true;
  if (STOCKHOLM_DAY.format(nowMs) !== STOCKHOLM_DAY.format(startMs)) return false;
  return matches.some((match) => isRealMatch(match) && match.status !== 'scheduled' && match.status !== 'cancelled');
}

/** A match that has been "in progress" this long with not a single point entered is stuck, not live. */
export const STALE_LIVE_AFTER_MS = 90 * 60 * 1000;

/**
 * An `in_progress` match with an empty score long after it started (a start that was never followed up,
 * a result that never saved). It must not make the whole event look live: spectators see it as still to
 * be played. A match with any points entered is never stale, however long it takes.
 */
export function isStaleLiveMatch(match: Match, nowMs: number): boolean {
  if (match.status !== 'in_progress') return false;
  const started = match.startedAt ? Date.parse(match.startedAt) : NaN;
  if (Number.isNaN(started) || nowMs - started < STALE_LIVE_AFTER_MS) return false;
  const anyPoints = (match.score?.sets ?? []).some((set) => set.pair1Points > 0 || set.pair2Points > 0);
  return !anyPoints;
}
