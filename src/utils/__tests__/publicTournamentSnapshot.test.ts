import { describe, expect, it } from 'vitest';
import rulesSource from '../../../database.rules.json?raw';
import type { Announcement, Court, Group, Match, Pair, Tournament } from '../../types';
import {
  buildPublicSnapshotDeltaUpdates,
  buildPublicTournamentSnapshot,
  buildPublicTournamentSnapshots,
  buildPublicTournamentSnapshotUpdates,
  type PublicTournamentSnapshot,
} from '../publicTournamentSnapshot';
import { estimateJsonBytes } from '../firebaseSyncDeltas';

const baseTournament: Tournament = {
  id: 't1',
  name: 'Spring Open',
  date: '2026-05-02',
  venue: 'Main Hall',
  numberOfCourts: 2,
  status: 'group_stage',
  settings: {
    pointsPerSet: 21,
    numberOfSets: 3,
    deuceRule: 'standard',
    pairsAdvancingPerGroup: 2,
    thirdPlacePlayoff: true,
  },
  createdAt: '2026-05-02T08:00:00.000Z',
  updatedAt: '2026-05-02T08:00:00.000Z',
};

const pair: Pair = {
  id: 'p1',
  teamName: 'Team One',
  player1: { id: 'u1', name: 'Alice Private', phone: '+46700000001', email: 'alice@example.com' },
  player2: { id: 'u2', name: 'Bob Private', phone: '+46700000002', email: 'bob@example.com' },
  tournamentId: 't1',
  isActive: true,
  checkedIn: true,
  checkedInAt: '2026-05-02T08:30:00.000Z',
  createdAt: '2026-05-02T08:10:00.000Z',
};

const match: Match = {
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
  createdAt: '2026-05-02T08:20:00.000Z',
};

const group: Group = {
  id: 'g1',
  tournamentId: 't1',
  name: 'A',
  pairIds: ['p1', 'p2'],
  matchIds: ['m1'],
  createdAt: '2026-05-02T08:15:00.000Z',
};

const court: Court = {
  id: 'c1',
  tournamentId: 't1',
  name: 'Court 1',
  status: 'available',
  matchesPlayed: 0,
};

const announcement: Announcement = {
  id: 'a1',
  tournamentId: 't1',
  message: 'Welcome',
  authorId: 'owner-user-id',
  authorName: 'Organizer',
  createdAt: '2026-05-02T08:25:00.000Z',
  isPinned: true,
};

describe('public tournament snapshots', () => {
  it('never publishes payment state, private to organizers', () => {
    const paidPair: Pair = { ...pair, paymentStatus: 'paid', paymentConfirmed: true };
    const snapshot = buildPublicTournamentSnapshot(
      't1', { t1: baseTournament }, { p1: paidPair }, { m1: match }, { g1: group }, { c1: court }, { a1: announcement },
      '2026-05-02T09:00:00.000Z'
    );
    expect(snapshot?.pairs.p1.teamName).toBe('Team One');
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toMatch(/payment/i);
    expect(serialized).not.toContain('paymentConfirmed');
  });

  it('keeps scoreboard data while stripping player contact and private names', () => {
    const snapshot = buildPublicTournamentSnapshot(
      't1',
      { t1: baseTournament },
      { p1: pair },
      { m1: match },
      { g1: group },
      { c1: court },
      { a1: announcement },
      '2026-05-02T09:00:00.000Z'
    );

    expect(snapshot).not.toBeNull();
    expect(snapshot?.pairs.p1.teamName).toBe('Team One');
    expect(snapshot?.matches.m1.id).toBe('m1');
    expect(snapshot?.groups.g1.pairIds).toEqual(['p1', 'p2']);
    expect(snapshot?.announcements.a1.authorId).toBe('public');

    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('+46700000001');
    expect(serialized).not.toContain('alice@example.com');
    expect(serialized).not.toContain('Alice Private');
    expect(serialized).not.toContain('owner-user-id');
    expect(serialized).not.toContain('scoreHistory');
  });

  it('publishes parent Tourny Style snapshots with child category data', () => {
    const childTournament: Tournament = {
      ...baseTournament,
      id: 't1-child',
      parentTournamentId: 't1',
      categoryId: 'mixed',
      categoryLabel: 'Mixed Doubles',
    };
    const parentTournament: Tournament = {
      ...baseTournament,
      childTournamentIds: ['t1-child'],
      tournyStyleEnabled: true,
    };
    const childPair: Pair = { ...pair, id: 'p2', tournamentId: 't1-child', teamName: 'Child Team' };

    const snapshots = buildPublicTournamentSnapshots(
      { t1: parentTournament, 't1-child': childTournament },
      { p1: pair, p2: childPair },
      { m1: { ...match, tournamentId: 't1-child' } },
      {},
      {},
      {},
      '2026-05-02T09:00:00.000Z'
    );

    expect(Object.keys(snapshots).sort()).toEqual(['t1', 't1-child']);
    expect(snapshots.t1.tournaments['t1-child']).toBeDefined();
    expect(snapshots.t1.pairs.p2.teamName).toBe('Child Team');
    expect(snapshots.t1.matches.m1.tournamentId).toBe('t1-child');
    expect(snapshots['t1-child'].tournaments.t1).toBeUndefined();
    expect(snapshots['t1-child'].pairs.p2.teamName).toBe('Child Team');
  });

  it('builds scoped public snapshot updates without touching unrelated tournaments', () => {
    const unrelatedTournament: Tournament = {
      ...baseTournament,
      id: 't2',
      name: 'Other Open',
    };
    const unrelatedPair: Pair = {
      ...pair,
      id: 'p2',
      tournamentId: 't2',
      teamName: 'Other Team',
    };

    const updates = buildPublicTournamentSnapshotUpdates({
      tournamentIds: ['t1'],
      tournaments: { t1: baseTournament, t2: unrelatedTournament },
      pairs: { p1: pair, p2: unrelatedPair },
      matches: { m1: match, m2: { ...match, id: 'm2', tournamentId: 't2' } },
      groups: { g1: group, g2: { ...group, id: 'g2', tournamentId: 't2' } },
      courts: { c1: court, c2: { ...court, id: 'c2', tournamentId: 't2' } },
      announcements: { a1: announcement, a2: { ...announcement, id: 'a2', tournamentId: 't2' } },
      updatedAt: '2026-05-02T09:00:00.000Z',
    });

    expect(Object.keys(updates)).toEqual(['publicTournaments/t1']);
    expect(updates['publicTournaments/t1']?.tournaments.t2).toBeUndefined();
    expect(updates['publicTournaments/t1']?.pairs.p2).toBeUndefined();
    expect(updates['publicTournaments/t1']?.matches.m2).toBeUndefined();
    expect(updates['publicTournaments/t1']?.groups.g2).toBeUndefined();
    expect(updates['publicTournaments/t1']?.courts.c2).toBeUndefined();
    expect(updates['publicTournaments/t1']?.announcements.a2).toBeUndefined();
  });

  it('writes tombstones for deleted public tournament snapshots', () => {
    const updates = buildPublicTournamentSnapshotUpdates({
      tournamentIds: ['t1', 't2'],
      deletedTournamentIds: ['t1'],
      tournaments: { t2: { ...baseTournament, id: 't2' } },
      pairs: {},
      matches: {},
      groups: {},
      courts: {},
      announcements: {},
      updatedAt: '2026-05-02T09:00:00.000Z',
    });

    expect(updates['publicTournaments/t1']).toBeNull();
    expect(updates['publicTournaments/t2']).not.toBeNull();
  });
});

describe('registration window in public snapshot', () => {
  it('exposes the registration window fields to anonymous spectators', () => {
    const tournament: Tournament = {
      ...baseTournament,
      status: 'registration',
      registrationOpensAt: '2026-03-01T09:00:00.000Z',
      registrationDeadlineAt: '2026-03-29T10:00:00.000Z',
    };
    const snapshot = buildPublicTournamentSnapshot('t1', { t1: tournament }, {}, {}, {}, {}, {});
    expect(snapshot?.tournaments.t1).toMatchObject({
      registrationOpensAt: '2026-03-01T09:00:00.000Z',
      registrationDeadlineAt: '2026-03-29T10:00:00.000Z',
    });
  });

  it('never publishes withdrawal details, and only fields the database rules accept', () => {
    const withdrawn: Pair = { ...pair, withdrawnAt: '2026-05-02T09:00:00.000Z', withdrawalReason: 'Injury' };
    const snapshot = buildPublicTournamentSnapshot('t1', { t1: baseTournament }, { p1: withdrawn }, { m1: match }, {}, {}, {});
    expect(JSON.stringify(snapshot)).not.toContain('Injury');
    expect(snapshot?.pairs.p1).toMatchObject({ isActive: false, withdrawn: true });
    expect(snapshot?.pairs.p1).not.toHaveProperty('withdrawnAt');
    expect(snapshot?.pairs.p1).not.toHaveProperty('withdrawalReason');

    // The rules refuse the whole snapshot write if a team carries a field they do not list (this broke publishing once).
    const rules = JSON.parse(rulesSource).rules.publicTournaments.$tid;
    const fieldsOf = (node: Record<string, unknown>) => new Set(Object.keys(node).filter((k) => !k.startsWith('.') && !k.startsWith('$')));
    const pairFields = fieldsOf(rules.pairs.$pid);
    Object.keys(snapshot?.pairs.p1 ?? {}).forEach((key) => expect(pairFields.has(key), `pair field "${key}" is not in database.rules.json`).toBe(true));
    const topFields = fieldsOf(rules);
    Object.keys(snapshot ?? {}).forEach((key) => expect(topFields.has(key), `snapshot field "${key}" is not in database.rules.json`).toBe(true));
  });
});


describe('buildPublicSnapshotDeltaUpdates', () => {
  function deltaSnapshot(
    overrides: Partial<PublicTournamentSnapshot> = {}
  ): PublicTournamentSnapshot {
    return {
      tournaments: { t1: baseTournament },
      pairs: {},
      matches: {
        m1: { ...match, status: 'in_progress' },
        m2: { ...match, id: 'm2', status: 'scheduled' },
      },
      groups: {},
      courts: {},
      announcements: {},
      updatedAt: '2026-12-18T10:00:00.000Z',
      ...overrides,
    };
  }

  it('publishes only the changed match child plus updatedAt', () => {
    const previous = deltaSnapshot();
    const next = deltaSnapshot({
      matches: { ...previous.matches, m1: { ...previous.matches.m1, status: 'completed' } },
      updatedAt: '2026-12-18T10:01:00.000Z',
    });
    const updates = buildPublicSnapshotDeltaUpdates('t1', previous, next);
    expect(Object.keys(updates).sort()).toEqual([
      'publicTournaments/t1/matches/m1',
      'publicTournaments/t1/updatedAt',
    ]);
    expect(updates['publicTournaments/t1/updatedAt']).toBe(next.updatedAt);
  });

  it('publishes deletions as null child updates', () => {
    const previous = deltaSnapshot();
    const next = deltaSnapshot({
      matches: { m1: previous.matches.m1 },
      updatedAt: '2026-12-18T10:01:00.000Z',
    });
    expect(buildPublicSnapshotDeltaUpdates('t1', previous, next)['publicTournaments/t1/matches/m2']).toBeNull();
  });

  it('publishes nothing when no public child changed', () => {
    const previous = deltaSnapshot();
    const next = deltaSnapshot({ updatedAt: '2026-12-18T10:01:00.000Z' });
    expect(buildPublicSnapshotDeltaUpdates('t1', previous, next)).toEqual({});
  });

  it('leaves seeking partners untouched when the list is unknown', () => {
    const previous = deltaSnapshot({
      seekingPartners: { s1: { id: 's1', categoryId: 't1', firstName: 'Alex' } },
    });
    const next = deltaSnapshot({
      matches: { ...previous.matches, m1: { ...previous.matches.m1, status: 'completed' } },
      updatedAt: '2026-12-18T10:01:00.000Z',
    });
    const updates = buildPublicSnapshotDeltaUpdates('t1', previous, next);
    expect(Object.keys(updates).some((path) => path.includes('seekingPartners'))).toBe(false);
  });

  it('diffs seeking partners when the list is known, including clearing it', () => {
    const previous = deltaSnapshot({
      seekingPartners: { s1: { id: 's1', categoryId: 't1', firstName: 'Alex' } },
    });
    const next = deltaSnapshot({
      seekingPartners: {},
      updatedAt: '2026-12-18T10:01:00.000Z',
    });
    expect(buildPublicSnapshotDeltaUpdates('t1', previous, next)['publicTournaments/t1/seekingPartners/s1']).toBeNull();
  });
});

describe('estimateJsonBytes', () => {
  it('measures UTF-8 payload size', () => {
    expect(estimateJsonBytes({ a: 1 })).toBe(7);
    expect(estimateJsonBytes(undefined)).toBe(0);
  });
});
