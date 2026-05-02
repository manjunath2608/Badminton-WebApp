import { describe, expect, it } from 'vitest';
import type { Court, Group, Match, Pair, Tournament } from '../../types';
import { buildTournamentHealthReport, getTournamentHealthRepairPlan } from '../tournamentHealth';

const tournament: Tournament = {
  id: 't1',
  name: 'Health Check Open',
  date: '2026-05-02',
  venue: 'Main Hall',
  numberOfCourts: 1,
  status: 'group_stage',
  settings: {
    pointsPerSet: 21,
    numberOfSets: 3,
    deuceRule: 'standard',
    pairsAdvancingPerGroup: 1,
    thirdPlacePlayoff: true,
  },
  createdAt: '2026-05-02T08:00:00.000Z',
  updatedAt: '2026-05-02T08:00:00.000Z',
};

const pair = (id: string, teamName = id): Pair => ({
  id,
  teamName,
  player1: { id: `${id}-1`, name: '' },
  player2: { id: `${id}-2`, name: '' },
  tournamentId: 't1',
  isActive: true,
  createdAt: '2026-05-02T08:00:00.000Z',
});

const match = (overrides: Partial<Match> = {}): Match => ({
  id: 'm1',
  tournamentId: 't1',
  pair1Id: 'p1',
  pair2Id: 'p2',
  status: 'scheduled',
  stage: 'group',
  groupId: 'g1',
  score: {
    sets: [],
    setsWonByPair1: 0,
    setsWonByPair2: 0,
    totalPointsPair1: 0,
    totalPointsPair2: 0,
    isComplete: false,
  },
  createdAt: '2026-05-02T08:05:00.000Z',
  ...overrides,
});

const group: Group = {
  id: 'g1',
  tournamentId: 't1',
  name: 'A',
  pairIds: ['p1', 'p2'],
  matchIds: ['m1'],
  createdAt: '2026-05-02T08:01:00.000Z',
};

const court = (overrides: Partial<Court> = {}): Court => ({
  id: 'c1',
  tournamentId: 't1',
  name: 'Court 1',
  status: 'available',
  matchesPlayed: 0,
  ...overrides,
});

describe('tournament health checks', () => {
  it('returns healthy when cross-record references line up', () => {
    const report = buildTournamentHealthReport({
      tournament,
      pairs: [pair('p1'), pair('p2')],
      matches: [match()],
      groups: [group],
      courts: [court()],
    });

    expect(report.isHealthy).toBe(true);
    expect(report.issues).toHaveLength(0);
  });

  it('detects missing teams and detached group matches', () => {
    const report = buildTournamentHealthReport({
      tournament,
      pairs: [pair('p1')],
      matches: [match({ groupId: 'missing-group' })],
      groups: [{ ...group, pairIds: ['p1', 'missing-pair'], matchIds: ['missing-match'] }],
      courts: [court()],
    });

    expect(report.criticalCount).toBeGreaterThanOrEqual(2);
    expect(report.issues.map((item) => item.type)).toContain('match_missing_pair');
    expect(report.issues.map((item) => item.type)).toContain('match_missing_group');
    expect(report.issues.map((item) => item.type)).toContain('group_missing_pair');
    expect(report.issues.map((item) => item.type)).toContain('group_missing_match');
  });

  it('detects stale court locks and returns a safe repair plan', () => {
    const report = buildTournamentHealthReport({
      tournament,
      pairs: [pair('p1'), pair('p2')],
      matches: [match({ status: 'completed', courtId: 'c1' })],
      groups: [group],
      courts: [court({ status: 'in_use', currentMatchId: 'm1' })],
    });

    expect(report.repairableCount).toBe(1);
    expect(report.issues.map((item) => item.type)).toContain('court_stale_current_match');
    expect(getTournamentHealthRepairPlan(report).courtIdsToClear).toEqual(['c1']);
  });

  it('detects double-booked live courts', () => {
    const report = buildTournamentHealthReport({
      tournament,
      pairs: [pair('p1'), pair('p2'), pair('p3')],
      matches: [
        match({ id: 'm1', status: 'in_progress', courtId: 'c1' }),
        match({ id: 'm2', pair1Id: 'p2', pair2Id: 'p3', status: 'in_progress', courtId: 'c1' }),
      ],
      groups: [{ ...group, matchIds: ['m1', 'm2'] }],
      courts: [court({ status: 'in_use', currentMatchId: 'm1' })],
    });

    expect(report.issues.map((item) => item.type)).toContain('court_double_booked');
    expect(report.criticalCount).toBeGreaterThan(0);
  });
});
