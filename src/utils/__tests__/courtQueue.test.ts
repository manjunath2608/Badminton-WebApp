import { describe, expect, it } from 'vitest';
import type { Court, Group, Match, MatchStage } from '../../types';
import { buildCourtBoard, planKnockoutCourtAssignments } from '../courtQueue';

const empty = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
const court = (n: number, extra: Partial<Court> = {}): Court => ({ id: `c${n}`, tournamentId: 't', name: `Court ${n}`, status: 'available', matchesPlayed: 0, ...extra });
const group = (name: string, courtNo: number): Group => ({ id: `g${name}`, tournamentId: 't', name, pairIds: [], matchIds: [], courtId: `c${courtNo}`, createdAt: '' } as Group);
function match(id: string, extra: Partial<Match> = {}): Match {
  return { id, tournamentId: 't', pair1Id: `${id}-1`, pair2Id: `${id}-2`, stage: 'group' as MatchStage, status: 'scheduled', score: empty, createdAt: '', ...extra } as Match;
}
const groupMatches = (name: string, courtNo: number, statuses: Match['status'][]) =>
  statuses.map((status, i) => match(`${name}${i + 1}`, { groupId: `g${name}`, courtId: `c${courtNo}`, round: i + 1, status }));

// Men's Doubles: six groups on Courts 1, 2, 3, 4, 5 and 10.
const courts = [1, 2, 3, 4, 5, 10].map((n) => court(n));
const groups = [group('A', 1), group('B', 2), group('C', 3), group('D', 4), group('E', 5), group('F', 10)];

describe('court board', () => {
  it('lists each court in name order with the match on now and the rest in round order', () => {
    const ms = [
      ...groupMatches('A', 1, ['completed', 'in_progress', 'scheduled']),
      ...groupMatches('F', 10, ['scheduled', 'scheduled', 'scheduled']).reverse(),
    ];
    const board = buildCourtBoard(ms, courts, groups);
    expect(board.courts.map((q) => q.court.name)).toEqual(['Court 1', 'Court 2', 'Court 3', 'Court 4', 'Court 5', 'Court 10']);
    expect(board.courts[0].now?.id).toBe('A2');
    expect(board.courts[0].queue.map((m) => m.id)).toEqual(['A3']);
    expect(board.courts[5].queue.map((m) => m.id)).toEqual(['F1', 'F2', 'F3']);
  });

  it('a group match without its own court still queues on its group court', () => {
    const ms = [match('B1', { groupId: 'gB', round: 1 })];
    expect(buildCourtBoard(ms, courts, groups).courts[1].queue.map((m) => m.id)).toEqual(['B1']);
  });

  it('knockout matches without a court wait; byes and slots without both teams are left out', () => {
    const ms = [
      match('qf1', { stage: 'quarterfinal' }),
      match('r16', { stage: 'round_of_16' }),
      match('bye', { stage: 'round_of_16', isBye: true, status: 'completed' }),
      match('tbd', { stage: 'semifinal', pair2Id: '' }),
    ];
    expect(buildCourtBoard(ms, courts, groups).waiting.map((m) => m.id)).toEqual(['r16', 'qf1']);
  });
});

describe('knockout court dispatch', () => {
  it('fills only courts whose group is done, one match each, earliest round and main bracket first', () => {
    const ms = [
      ...groupMatches('A', 1, ['completed', 'completed', 'completed']),
      ...groupMatches('B', 2, ['completed', 'completed', 'in_progress']),
      ...groupMatches('C', 3, ['completed', 'completed', 'scheduled']),
      ...groupMatches('D', 4, ['completed', 'completed', 'completed']),
      ...groupMatches('E', 5, ['completed', 'completed', 'completed']),
      ...groupMatches('F', 10, ['completed', 'completed', 'completed']),
      match('plate-qf', { stage: 'quarterfinal', bracket: 'plate' }),
      match('main-qf', { stage: 'quarterfinal' }),
      match('r16-a', { stage: 'round_of_16' }),
      match('r16-b', { stage: 'round_of_16' }),
    ];
    const plan = planKnockoutCourtAssignments(ms, courts, groups);
    expect(plan).toEqual([
      { matchId: 'r16-a', courtId: 'c1' },
      { matchId: 'r16-b', courtId: 'c4' },
      { matchId: 'main-qf', courtId: 'c5' },
      { matchId: 'plate-qf', courtId: 'c10' },
    ]);

    // Applied, every free court now has its next match: nothing more to do.
    const applied = ms.map((m) => {
      const a = plan.find((p) => p.matchId === m.id);
      return a ? { ...m, courtId: a.courtId } : m;
    });
    expect(planKnockoutCourtAssignments(applied, courts, groups)).toEqual([]);
  });

  it('never sends a team that is still on court, and skips courts in maintenance', () => {
    const ms = [
      ...groupMatches('A', 1, ['completed', 'completed', 'completed']),
      match('live', { stage: 'quarterfinal', courtId: 'c2', status: 'in_progress', pair1Id: 'x', pair2Id: 'y' }),
      match('sf', { stage: 'semifinal', pair1Id: 'x', pair2Id: 'z' }),
      match('plate', { stage: 'semifinal', bracket: 'plate' }),
    ];
    const c = [court(1, { status: 'maintenance' }), court(2, { status: 'in_use', currentMatchId: 'live' }), court(3)];
    expect(planKnockoutCourtAssignments(ms, c, [group('A', 1)])).toEqual([{ matchId: 'plate', courtId: 'c3' }]);
  });
});
