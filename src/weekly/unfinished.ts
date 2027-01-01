import { sessionFee, sessionPayments, type Ledger } from './finance';
import type { Session } from './schedule';
import { sessionTimes } from './sessionCalendar';

export interface UnfinishedInfo {
  unpaidCount: number;
  /** Total owed by unpaid roster players, in öre (0 when fee unknown). */
  owedOre: number;
  shuttlesMissing: boolean;
}

/**
 * Sessions needing admin attention ("Unfinished" segment):
 * - any non-archived, non-cancelled session with unpaid roster players
 *   (upcoming or past), or
 * - a past (ended) session with no shuttle count logged.
 * Upcoming sessions never count as shuttle-missing — shuttles are
 * logged after play. Sorted most recent first.
 */
export function unfinishedSessions(
  entries: [string, Session][],
  ledger: Ledger | null | undefined,
  usage: Record<string, number> | null | undefined,
  now: number,
): { items: [string, Session][]; info: Record<string, UnfinishedInfo> } {
  const info: Record<string, UnfinishedInfo> = {};
  const items = entries.filter(([id, session]) => {
    if (session.archived || session.cancelled) return false;
    const unpaidCount = ledger
      ? sessionPayments(id, session, ledger).roster.filter(
          (row) => row.status === 'unpaid',
        ).length
      : 0;
    const fee = ledger ? sessionFee(id, session, ledger) : undefined;
    const ended = (sessionTimes(session)?.end ?? Infinity) <= now;
    const count = usage?.[id];
    const shuttlesMissing =
      ended && !(Number.isSafeInteger(count) && (count as number) >= 0);
    if (!unpaidCount && !shuttlesMissing) return false;
    info[id] = {
      unpaidCount,
      owedOre: fee ? unpaidCount * fee : 0,
      shuttlesMissing,
    };
    return true;
  });
  items.sort(
    ([, a], [, b]) =>
      b.startsAt.localeCompare(a.startsAt) || a.venue.localeCompare(b.venue, 'sv'),
  );
  return { items, info };
}
