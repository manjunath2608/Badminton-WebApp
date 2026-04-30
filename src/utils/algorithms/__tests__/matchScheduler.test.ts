import { describe, expect, it } from 'vitest';
import { Court, Match } from '../../../types';
import { autoScheduleMatches } from '../matchScheduler';

const score = {
  sets: [],
  setsWonByPair1: 0,
  setsWonByPair2: 0,
  totalPointsPair1: 0,
  totalPointsPair2: 0,
  isComplete: false,
};

function match(id: string, pair1Id: string, pair2Id: string, round = 1): Match {
  return {
    id,
    tournamentId: 't1',
    pair1Id,
    pair2Id,
    score,
    status: 'scheduled',
    stage: 'group',
    groupId: 'g1',
    round,
    createdAt: `2026-04-30T09:0${round}:00`,
  };
}

function court(id: string, status: Court['status'] = 'available'): Court {
  return {
    id,
    tournamentId: 't1',
    name: id,
    status,
    matchesPlayed: 0,
  };
}

describe('autoScheduleMatches', () => {
  it('never schedules the same pair twice in the same time slot', () => {
    const plan = autoScheduleMatches(
      [
        match('m1', 'a', 'b', 1),
        match('m2', 'a', 'c', 2),
        match('m3', 'b', 'c', 3),
      ],
      [court('c1'), court('c2')],
      { startTime: '2026-04-30T09:00:00', matchMinutes: 20, breakMinutes: 5 }
    );

    expect(plan).toHaveLength(3);
    expect(new Set(plan.map((item) => item.scheduledTime)).size).toBe(3);
  });

  it('fills available courts in each slot when matches do not conflict', () => {
    const plan = autoScheduleMatches(
      [
        match('m1', 'a', 'b', 1),
        match('m2', 'c', 'd', 1),
        match('m3', 'e', 'f', 2),
        match('m4', 'g', 'h', 2),
      ],
      [court('c1'), court('c2')],
      { startTime: '2026-04-30T09:00:00', matchMinutes: 20, breakMinutes: 0 }
    );

    expect(plan.filter((item) => item.scheduledTime === '2026-04-30T09:00:00')).toHaveLength(2);
    expect(plan.filter((item) => item.scheduledTime === '2026-04-30T09:20:00')).toHaveLength(2);
  });

  it('skips maintenance courts', () => {
    const plan = autoScheduleMatches(
      [match('m1', 'a', 'b'), match('m2', 'c', 'd')],
      [court('c1', 'maintenance'), court('c2')],
      { startTime: '2026-04-30T09:00:00' }
    );

    expect(plan.map((item) => item.courtId)).toEqual(['c2', 'c2']);
  });
});
