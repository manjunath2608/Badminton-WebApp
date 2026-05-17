import { describe, expect, it } from 'vitest';
import type { Tournament } from '../../types';
import {
  buildChildRecordUpdates,
  getPublicSnapshotIdsForTournamentIds,
  getTouchedTournamentIdsForSyncChange,
} from '../firebaseSyncDeltas';

describe('firebase sync deltas', () => {
  it('builds child-scoped updates for changed and deleted records only', () => {
    const previous = {
      m1: { id: 'm1', score: 0 },
      m2: { id: 'm2', score: 1 },
      m3: { id: 'm3', score: 2 },
    };
    const next = {
      m1: { id: 'm1', score: 21 },
      m2: { id: 'm2', score: 1 },
    };

    const delta = buildChildRecordUpdates('matches', next, previous);

    expect(delta).toEqual({
      updates: {
        'matches/m1': { id: 'm1', score: 21 },
        'matches/m3': null,
      },
      changedChildIds: ['m1', 'm3'],
      deletedChildIds: ['m3'],
    });
  });

  it('returns no writes when records are unchanged', () => {
    const previous = { c1: { id: 'c1', status: 'available' } };
    const next = { c1: { id: 'c1', status: 'available' } };

    expect(buildChildRecordUpdates('courts', next, previous)).toEqual({
      updates: {},
      changedChildIds: [],
      deletedChildIds: [],
    });
  });

  it('uses both previous and next tournament ids when a scoped record moves', () => {
    const previous = { p1: { id: 'p1', tournamentId: 't1' } };
    const next = { p1: { id: 'p1', tournamentId: 't2' } };

    expect(getTouchedTournamentIdsForSyncChange('pairs', next, previous, ['p1']).sort()).toEqual(['t1', 't2']);
  });

  it('expands public snapshot updates to parent and child tournament roots', () => {
    const parent: Tournament = {
      id: 'parent',
      name: 'Parent',
      date: '2026-05-02',
      venue: 'Hall',
      numberOfCourts: 2,
      status: 'group_stage',
      settings: {
        pointsPerSet: 21,
        numberOfSets: 3,
        deuceRule: 'standard',
        pairsAdvancingPerGroup: 2,
        thirdPlacePlayoff: true,
      },
      childTournamentIds: ['child'],
      createdAt: '2026-05-02T08:00:00.000Z',
      updatedAt: '2026-05-02T08:00:00.000Z',
    };
    const child: Tournament = {
      ...parent,
      id: 'child',
      name: 'Child',
      parentTournamentId: 'parent',
      childTournamentIds: [],
    };

    expect(getPublicSnapshotIdsForTournamentIds(['child'], { parent, child }).sort()).toEqual(['child', 'parent']);
  });
});
