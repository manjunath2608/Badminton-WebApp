import { sessionCapacity } from './courts';
import { sessionTimes, type CalendarSession } from './sessionCalendar';

export interface CapacitySession extends Omit<CalendarSession, 'cancelled'> {
  players?: string;
  waitlist?: string;
  capacity?: number;
  cancelled?: boolean;
  archived?: boolean;
}

const countNames = (value = '') => value.split(/[,\n]/).map(s => s.trim()).filter(Boolean).length;

/** A session is completed once its Stockholm end time has passed. */
export function isCompletedSession(session: CapacitySession, now = Date.now()): boolean {
  if (session.cancelled || session.archived) return false;
  const end = sessionTimes(session)?.end;
  return end !== undefined && end <= now;
}

export function capacitySummary(session: CapacitySession, now = Date.now()) {
  const count = countNames(session.players);
  const waitlist = countNames(session.waitlist);
  const capacity = sessionCapacity(session);
  const completed = isCompletedSession(session, now);
  const full = !!capacity && count >= capacity;
  const spotsLeft = capacity ? Math.max(0, capacity - count) : undefined;
  const waitlistText = waitlist ? ` · ${waitlist} on waitlist` : '';
  const label = !capacity
    ? `${count} signed up${waitlistText}`
    : full
      ? `${count} of ${capacity} places taken · Full${waitlistText}`
      : `${count} of ${capacity} places taken · ${spotsLeft} spot${spotsLeft === 1 ? '' : 's'} left${waitlistText}`;
  const compact = !capacity
    ? `${count} signed up`
    : full
      ? `${count}/${capacity} · Full${waitlist ? ` · ${waitlist} waiting` : ''}`
      : `${count}/${capacity} · ${spotsLeft} spot${spotsLeft === 1 ? '' : 's'} left`;
  return { count, waitlist, capacity, completed, full, spotsLeft, label, compact };
}
