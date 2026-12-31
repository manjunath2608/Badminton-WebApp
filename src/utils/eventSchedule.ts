import type { Tournament } from '../types';
import { REGISTRATION_TIME_ZONE, parseVenueInstant } from './registrationWindow';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * "Starts in" text: whole days while the event is a day or more away ("21 days"), then
 * hours and minutes ("5 h 12 min"), then minutes. Returns "Starting now" once it has begun.
 */
export function formatStartsIn(msUntilStart: number): string {
  if (msUntilStart <= 0) return 'Starting now';
  if (msUntilStart >= DAY) {
    const days = Math.floor(msUntilStart / DAY);
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }
  const totalMinutes = Math.max(1, Math.floor(msUntilStart / MINUTE));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
}

/** Milliseconds until the event starts, or null when there is no start instant. */
export function msUntilEventStart(tournament: Pick<Tournament, 'startsAt'>, now: number): number | null {
  const start = parseVenueInstant(tournament.startsAt);
  return start === null ? null : start - now;
}

const dayFormatter = (timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const stockholmDay = dayFormatter(REGISTRATION_TIME_ZONE);
const stockholmTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: REGISTRATION_TIME_ZONE,
  hourCycle: 'h23',
  hour: '2-digit',
  minute: '2-digit',
});

export interface EventDateParts {
  /** e.g. "Sat 31 Oct 2026" or "Sat 31 Oct 2026 – Sun 1 Nov 2026". */
  date: string;
  /** e.g. "09:00–15:00" (Stockholm, 24h), or null when only a date is known. */
  time: string | null;
}

/** Date and time of the event for display, in Europe/Stockholm, 24h. */
export function getEventDateParts(
  tournament: Pick<Tournament, 'date' | 'startsAt' | 'endsAt' | 'registrationInfo'>
): EventDateParts {
  const custom = tournament.registrationInfo?.dateText?.trim();
  if (custom) return { date: custom, time: null };

  const start = parseVenueInstant(tournament.startsAt);
  if (start !== null) {
    const startDay = stockholmDay.format(new Date(start));
    const startTime = stockholmTime.format(new Date(start));
    const end = parseVenueInstant(tournament.endsAt);
    if (end === null || end <= start) return { date: startDay, time: startTime };
    const endDay = stockholmDay.format(new Date(end));
    const endTime = stockholmTime.format(new Date(end));
    return endDay === startDay
      ? { date: startDay, time: `${startTime}–${endTime}` }
      : { date: `${startDay} – ${endDay}`, time: `${startTime} – ${endTime}` };
  }

  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(tournament.date || '');
  if (dateOnly) {
    const noon = Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12);
    return { date: dayFormatter('UTC').format(new Date(noon)), time: null };
  }
  return { date: tournament.date || '', time: null };
}
