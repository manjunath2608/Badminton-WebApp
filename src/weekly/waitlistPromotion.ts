import { normalizeName, rosterNames } from './club';
import { sessionCapacity } from './courts';
import { sessionTimes } from './sessionCalendar';
import type { Session } from './schedule';

/**
 * Who to offer a just-freed roster spot to, if anyone.
 *
 * Called after a confirmed player is removed. Returns the head of the
 * waitlist only when promoting them fills a real spot: the session is
 * still live (not cancelled/archived/ended), the roster is below court
 * capacity (extra places beyond capacity stay an explicit override, as
 * before), and the candidate is not already on the roster. Sessions
 * without a known capacity have no spot arithmetic, so the head of the
 * queue is offered.
 */
export function waitlistPromotionCandidate(
  session: Session,
  rosterAfterRemoval: string[],
  now: number = Date.now(),
): string | null {
  if (session.cancelled || session.archived) return null;
  const times = sessionTimes(session);
  if (times && times.end <= now) return null;
  const capacity = sessionCapacity(session);
  if (capacity && rosterAfterRemoval.length >= capacity) return null;
  const onRoster = new Set(rosterAfterRemoval.map(normalizeName));
  const candidate = rosterNames(session.waitlist ?? '').find(
    (name) => !onRoster.has(normalizeName(name)),
  );
  return candidate ?? null;
}
