import { stockholmLocalToInstant } from '../utils/stockholmTime.js';
export interface CalendarSession {
  startsAt: string; // Stockholm wall time
  duration: string;
  venue: string;
  courts: string;
  cancelled: boolean;
}

export function durationMinutes(value: string): number | undefined {
  const duration =
    /^(?:(\d+(?:[.,]\d+)?)\s*(?:hours?|hrs?|h))?\s*(?:(\d+)\s*(?:minutes?|mins?|m))?$/i.exec(
      value.trim(),
    );
  const minutes =
    Number((duration?.[1] ?? '0').replace(',', '.')) * 60 +
    Number(duration?.[2] ?? 0);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : undefined;
}

// Two hours is the club's standard booking and the default for legacy free-text durations.
export function sessionTimes(
  s: Pick<CalendarSession, 'startsAt' | 'duration'>,
) {
  const start = stockholmLocalToInstant(s.startsAt);
  if (!start) return null;
  const minutes = durationMinutes(s.duration);
  return { start, end: Date.parse(start) + (minutes || 120) * 60000 };
}

export function weeklyCalendarEvent(id: string, session: CalendarSession) {
  const times = sessionTimes(session);
  if (!times) return null;
  return {
    uid: 'weekly-' + id,
    title: 'Weekly badminton · ' + session.venue,
    startsAt: times.start,
    endsAt: new Date(times.end).toISOString(),
    location: session.venue,
    description: session.courts ? 'Courts ' + session.courts : '',
    cancelled: session.cancelled,
  };
}
