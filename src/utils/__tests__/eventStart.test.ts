import { describe, expect, it } from 'vitest';
import type { Match } from '../../types';
import { eventStartMs, isEventUnderway, isStaleLiveMatch, startInstantMs } from '../eventStart';

const match = (status: Match['status'], extra: Partial<Match> = {}) => ({ id: status, tournamentId: 't', pair1Id: 'a', pair2Id: 'b', status, stage: 'group', ...extra } as Match);

describe('event start', () => {
  it('reads a stored wall time as Stockholm time, whatever the device zone', () => {
    // 31 Oct 2026 is CET (UTC+1)
    expect(startInstantMs({ startsAt: '2026-10-31T10:00:00', date: '2026-10-31' })).toBe(Date.parse('2026-10-31T09:00:00Z'));
    expect(startInstantMs({ date: '2026-10-31' })).toBe(Date.parse('2026-10-30T23:00:00Z'));
    expect(startInstantMs({ startsAt: '2026-10-31T09:00:00Z', date: '2026-10-31' })).toBe(Date.parse('2026-10-31T09:00:00Z'));
  });

  it('takes the earliest of the event and its categories', () => {
    expect(eventStartMs([
      { startsAt: '2026-10-31T10:00:00', date: '2026-10-31' },
      { startsAt: '2026-10-31T09:45:00', date: '2026-10-31' },
    ])).toBe(Date.parse('2026-10-31T08:45:00Z'));
  });

  it('is live from the start time, or earlier on the day once a real match is under way', () => {
    const start = Date.parse('2026-10-31T09:00:00Z');
    expect(isEventUnderway(start, start, [])).toBe(true);
    expect(isEventUnderway(start, start - 60_000, [])).toBe(false);
    // on the day, an early start counts
    expect(isEventUnderway(start, start - 10 * 60_000, [match('in_progress')])).toBe(true);
    // the day before, a test start does not
    expect(isEventUnderway(start, start - 24 * 3_600_000, [match('in_progress'), match('completed')])).toBe(false);
    // byes never count
    expect(isEventUnderway(start, start - 10 * 60_000, [match('completed', { isBye: true })])).toBe(false);
    expect(isEventUnderway(null, 0, [])).toBe(true);
  });
});

describe('connection pill', () => {
  it('says "Up to date" instead of "Live" before the event', async () => {
    const { syncPresentation } = await import('../../components/spectator/syncPresentation');
    expect(syncPresentation('synced', false).label).toBe('Up to date');
    expect(syncPresentation('synced').label).toBe('Live');
  });
});

describe('stale live matches', () => {
  const now = Date.parse('2026-10-31T13:00:00Z');
  const empty = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
  const started = (minutesAgo: number, score: Match['score'] = empty) => match('in_progress', { startedAt: new Date(now - minutesAgo * 60_000).toISOString(), score });

  it('is stale only after 90 minutes with no points at all', () => {
    expect(isStaleLiveMatch(started(30), now)).toBe(false);
    expect(isStaleLiveMatch(started(120), now)).toBe(true);
    expect(isStaleLiveMatch(started(120, { ...empty, sets: [{ pair1Points: 3, pair2Points: 0, isComplete: false }] }), now)).toBe(false);
  });

  it('never applies to matches that are not in progress or have no start time', () => {
    expect(isStaleLiveMatch(match('scheduled'), now)).toBe(false);
    expect(isStaleLiveMatch(match('in_progress', { score: empty }), now)).toBe(false);
  });
});
