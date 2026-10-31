import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useUnstartAbandonedScoring } from '../../hooks/useUnstartAbandonedScoring';
import { buildMatchCommand } from '../../services/matchCommands';
import type { Court, Group, Match, MatchScore, Tournament } from '../../types';
import { planKnockoutCourtAssignments } from '../../utils/courtQueue';
import { getMatchScoreRevision } from '../../utils/scoreRevision';
import { buildTournamentHealthReport, STALE_EMPTY_LIVE_MATCH_MS } from '../../utils/tournamentHealth';
import { useCourtStore } from '../courtStore';
import { useMatchStore } from '../matchStore';
import { useScoreHistoryStore } from '../scoreHistoryStore';

const T0 = '2026-10-31T10:00:00.000Z';
const empty: MatchScore = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
const won = (winnerId: string): MatchScore => ({
  sets: [
    { pair1Points: 21, pair2Points: 10, isComplete: true, winnerId },
    { pair1Points: 21, pair2Points: 12, isComplete: true, winnerId },
  ],
  setsWonByPair1: 2, setsWonByPair2: 0, totalPointsPair1: 42, totalPointsPair2: 22, winnerId, isComplete: true,
});

const court = (id: string, extra: Partial<Court> = {}): Court => ({ id, tournamentId: 't', name: `Court ${id.slice(1)}`, status: 'available', matchesPlayed: 0, ...extra });
const match = (id: string, extra: Partial<Match> = {}): Match => ({
  id, tournamentId: 't', pair1Id: `${id}-a`, pair2Id: `${id}-b`, score: empty, status: 'scheduled', stage: 'quarterfinal', createdAt: T0, ...extra,
});

function seed(matches: Match[], courts: Court[]) {
  useMatchStore.setState({ matches: Object.fromEntries(matches.map((m) => [m.id, m])) });
  useCourtStore.setState({ courts: Object.fromEntries(courts.map((c) => [c.id, c])) });
  useScoreHistoryStore.setState({ events: {} });
}

beforeEach(() => seed([], []));
afterEach(() => seed([], []));

describe('assignCourt only moves a match that has not started', () => {
  it('leaves a live or finished match on the court it is on (stale dispatcher plan)', () => {
    seed([
      match('live', { status: 'in_progress', courtId: 'c1', startedAt: T0 }),
      match('done', { status: 'completed', courtId: 'c1', score: won('done-a') }),
      match('queued'),
    ], [court('c1'), court('c2')]);
    const { assignCourt } = useMatchStore.getState();
    assignCourt('live', 'c2');
    assignCourt('done', 'c2');
    assignCourt('queued', 'c2');
    const { matches } = useMatchStore.getState();
    expect(matches.live.courtId).toBe('c1');
    expect(matches.done.courtId).toBe('c1');
    expect(matches.queued.courtId).toBe('c2');
  });

  it('does not rewrite a match whose court is already that court', () => {
    seed([match('q', { courtId: 'c1' })], [court('c1')]);
    const before = useMatchStore.getState().matches;
    useMatchStore.getState().assignCourt('q', 'c1');
    expect(useMatchStore.getState().matches).toBe(before);
  });
});

describe('Score History undo goes through the command layer', () => {
  it('taking back a result puts the match live again and re-claims its court', () => {
    seed([match('m1', { courtId: 'c1' })], [court('c1')]);
    const store = useMatchStore.getState();
    store.startMatch('m1', { now: '2026-10-31T10:01:00.000Z' });
    store.completeMatch('m1', won('m1-a'), { now: '2026-10-31T10:30:00.000Z' });
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'available', matchesPlayed: 1 });

    const result = useMatchStore.getState().restoreMatch('m1', 'in_progress', empty, { description: 'Undid Match Completed' });
    expect(result.ok).toBe(true);
    const restored = useMatchStore.getState().matches.m1;
    expect(restored.status).toBe('in_progress');
    expect(restored.completedAt).toBeUndefined();
    expect(restored.startedAt).toBe('2026-10-31T10:01:00.000Z');
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'in_use', currentMatchId: 'm1', matchesPlayed: 0 });
    const undo = Object.values(useScoreHistoryStore.getState().events).find((e) => e.type === 'score_undo');
    expect(undo).toMatchObject({ matchId: 'm1', previousStatus: 'completed', newStatus: 'in_progress', description: 'Undid Match Completed' });
  });

  it('does not take a court another live match is on', () => {
    seed([
      match('m1', { courtId: 'c1', status: 'completed', score: won('m1-a'), completedAt: T0 }),
      match('m2', { courtId: 'c1', status: 'in_progress', startedAt: T0 }),
    ], [court('c1', { status: 'in_use', currentMatchId: 'm2', matchesPlayed: 1 })]);
    useMatchStore.getState().restoreMatch('m1', 'in_progress', empty);
    expect(useMatchStore.getState().matches.m1.status).toBe('in_progress');
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'in_use', currentMatchId: 'm2', matchesPlayed: 1 });
  });

  it('taking back a forfeit leaves the court alone and clears completedAt', () => {
    seed([match('m1', { courtId: 'c1' })], [court('c1')]);
    useMatchStore.getState().forfeitMatch('m1', 'm1-a', 2, 21, { now: T0 });
    useMatchStore.getState().restoreMatch('m1', 'scheduled', empty);
    const restored = useMatchStore.getState().matches.m1;
    expect(restored).toMatchObject({ status: 'scheduled' });
    expect(restored.completedAt).toBeUndefined();
    expect(useCourtStore.getState().courts.c1.status).toBe('available');
  });
});

describe('a court under maintenance stays under maintenance', () => {
  it('scores a match assigned to it without flipping the court to in use', () => {
    seed([match('m1', { courtId: 'c1' })], [court('c1', { status: 'maintenance' })]);
    const result = useMatchStore.getState().startMatch('m1');
    expect(result.ok).toBe(true);
    expect(useMatchStore.getState().matches.m1.status).toBe('in_progress');
    expect(useCourtStore.getState().courts.c1.status).toBe('maintenance');
    useMatchStore.getState().completeMatch('m1', won('m1-a'));
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'maintenance', matchesPlayed: 0 });
  });
});

describe('force-releasing a court counts a played match only when it held one', () => {
  it('a stuck in-use flag with no match does not add to matchesPlayed', () => {
    seed([], [court('c1', { status: 'in_use', matchesPlayed: 3 })]);
    useCourtStore.getState().releaseCourtFromMatch('c1');
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'available', matchesPlayed: 3 });
  });
});

describe('two phones, stale data', () => {
  // Phone A finished m1 and started m2 on the same court; phone B has not heard yet and also completes m1.
  it('the stale phone can free a court a live match is on, and dispatch still leaves that court alone', () => {
    const c1 = court('c1', { status: 'in_use', currentMatchId: 'm1' });
    const staleMatches = { m1: match('m1', { status: 'in_progress', courtId: 'c1', startedAt: T0 }) };
    const staleCourts = { c1 };
    const staleResult = buildMatchCommand(
      { matches: staleMatches, courts: staleCourts, now: T0, createEventId: () => 'e' },
      { type: 'complete', matchId: 'm1', score: won('m1-a') },
    );
    expect(staleResult.ok).toBe(true);
    // Last write wins in the database: B's court record (available) lands after A's (m2 in use).
    const live = match('m2', { status: 'in_progress', courtId: 'c1', startedAt: T0 });
    const waiting = match('k1', { stage: 'final' });
    const matches = [match('m1', { status: 'completed', courtId: 'c1', score: won('m1-a') }), live, waiting];
    const courtAfterRace = { ...c1, status: 'available' as const, currentMatchId: undefined, matchesPlayed: 1 };
    expect(planKnockoutCourtAssignments(matches, [courtAfterRace], [])).toEqual([]);
  });

  it('a progress save prepared on a stale local copy is refused once the match changed here', () => {
    seed([match('m1', { status: 'in_progress', courtId: 'c1', startedAt: T0 })], [court('c1', { status: 'in_use', currentMatchId: 'm1' })]);
    const base = getMatchScoreRevision(useMatchStore.getState().matches.m1);
    useMatchStore.getState().completeMatch('m1', won('m1-a'));
    const result = useMatchStore.getState().saveMatchProgress('m1', empty, { expectedRevision: base });
    expect(result.ok).toBe(false);
    expect(useMatchStore.getState().matches.m1.status).toBe('completed');
  });
});

describe('knockout dispatch while matches and courts arrive from separate listeners', () => {
  const groups: Group[] = [];
  const final = match('k1', { stage: 'final' });

  it('never assigns in either arrival order while a match is live on the court', () => {
    const live = match('m1', { status: 'in_progress', courtId: 'c1', startedAt: T0 });
    const freshCourt = court('c1', { status: 'in_use', currentMatchId: 'm1' });
    const staleCourt = court('c1'); // courts listener has not delivered the start yet
    // matches first, courts second
    expect(planKnockoutCourtAssignments([live, final], [staleCourt], groups)).toEqual([]);
    expect(planKnockoutCourtAssignments([live, final], [freshCourt], groups)).toEqual([]);
    // courts first (in use), matches second (still the old queued copy): the court flag holds it
    const queued = match('m1', { courtId: 'c1' });
    expect(planKnockoutCourtAssignments([queued, final], [freshCourt], groups)).toEqual([]);
  });

  it('a court flagged in use for a finished match is not stuck: the next knockout match gets it', () => {
    const done = match('m1', { status: 'completed', courtId: 'c1', score: won('m1-a') });
    const stuck = court('c1', { status: 'in_use', currentMatchId: 'm1' });
    expect(planKnockoutCourtAssignments([done, final], [stuck], groups)).toEqual([{ matchId: 'k1', courtId: 'c1' }]);
    // ...but never a court under maintenance or one with a live match
    expect(planKnockoutCourtAssignments([done, final], [court('c1', { status: 'maintenance' })], groups)).toEqual([]);
  });

  it('two knockout matches queued on one court while another court is empty: the second moves', () => {
    const k1 = match('k1', { stage: 'semifinal', courtId: 'c2' });
    const k2 = match('k2', { stage: 'semifinal', courtId: 'c2' });
    const plan = planKnockoutCourtAssignments([k1, k2], [court('c1'), court('c2')], groups);
    expect(plan).toEqual([{ matchId: 'k2', courtId: 'c1' }]);
    const applied = [k1, { ...k2, courtId: 'c1' }];
    expect(planKnockoutCourtAssignments(applied, [court('c1'), court('c2')], groups)).toEqual([]);
  });

  it('never moves a group match off its group court', () => {
    const group = { id: 'gA', tournamentId: 't', name: 'A', pairIds: [], matchIds: [], courtId: 'c2', createdAt: '' } as Group;
    const g1 = match('g1', { stage: 'group', groupId: 'gA', courtId: 'c2', round: 1 });
    const g2 = match('g2', { stage: 'group', groupId: 'gA', courtId: 'c2', round: 2 });
    expect(planKnockoutCourtAssignments([g1, g2], [court('c1'), court('c2')], [group])).toEqual([]);
  });
});

describe('a live match nobody scored', () => {
  const tournament = { id: 't', status: 'knockout', settings: {} } as unknown as Tournament;
  const report = (m: Match, nowMs: number) => buildTournamentHealthReport({ tournament, pairs: [], matches: [m], groups: [], courts: [], now: nowMs })
    .issues.filter((i) => i.type === 'live_match_without_score');
  const started = Date.parse(T0);
  const stuck = match('final', { status: 'in_progress', startedAt: T0 });

  it('is flagged once it has been live with an empty score for a long time', () => {
    expect(report(stuck, started + STALE_EMPTY_LIVE_MATCH_MS - 1000)).toHaveLength(0);
    expect(report(stuck, started + STALE_EMPTY_LIVE_MATCH_MS + 1000)).toHaveLength(1);
  });

  it('is not flagged when points were saved', () => {
    const progress = match('final', {
      status: 'in_progress', startedAt: T0,
      score: { ...empty, sets: [{ pair1Points: 11, pair2Points: 9, isComplete: false }] },
    });
    expect(report(progress, started + 2 * STALE_EMPTY_LIVE_MATCH_MS)).toHaveLength(0);
  });
});

describe('leaving a score entry that auto-started the match', () => {
  function seedLive() {
    seed([match('final', { courtId: 'c1' })], [court('c1')]);
    const started = useMatchStore.getState().startMatch('final');
    expect(started.ok).toBe(true);
    return getMatchScoreRevision(useMatchStore.getState().matches.final);
  }

  it('puts the match back and frees the court when the page is left', () => {
    const revision = seedLive();
    const { unmount } = renderHook(() => useUnstartAbandonedScoring(() => ({ matchId: 'final', revision })));
    unmount();
    expect(useMatchStore.getState().matches.final.status).toBe('scheduled');
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'available', currentMatchId: undefined });
  });

  it('does the same on pagehide (reload or closed tab)', () => {
    const revision = seedLive();
    const { unmount } = renderHook(() => useUnstartAbandonedScoring(() => ({ matchId: 'final', revision })));
    window.dispatchEvent(new Event('pagehide'));
    expect(useMatchStore.getState().matches.final.status).toBe('scheduled');
    unmount();
  });

  it('leaves the match live when progress was saved meanwhile, or when nothing is pending', () => {
    const revision = seedLive();
    useMatchStore.getState().saveMatchProgress('final', { ...empty, sets: [{ pair1Points: 21, pair2Points: 15, isComplete: true, winnerId: 'final-a' }], setsWonByPair1: 1, totalPointsPair1: 21, totalPointsPair2: 15 });
    renderHook(() => useUnstartAbandonedScoring(() => ({ matchId: 'final', revision }))).unmount();
    expect(useMatchStore.getState().matches.final.status).toBe('in_progress');

    renderHook(() => useUnstartAbandonedScoring(() => null)).unmount();
    expect(useMatchStore.getState().matches.final.status).toBe('in_progress');
  });
});
