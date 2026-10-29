import { beforeEach, describe, expect, it } from 'vitest';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import {
  clearDanglingCourtIds,
  getBusyPairIds,
  getClaimedGroupCourtIds,
  reconcileChildTournaments,
  reconcileCourtsByName,
  resolveMatchCourtId,
} from '../tournamentActions';
import type { CategoryConfig, Group, Match, MatchStatus } from '../../types';

const NOW = '2026-10-31T09:00:00.000Z';
const emptyScore = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
const courtId = (tid: string, name: string) => useCourtStore.getState().getCourtsByTournament(tid).find((c) => c.name === name)!.id;

function match(id: string, status: MatchStatus, courtIdValue: string | undefined, overrides: Partial<Match> = {}): Match {
  return {
    id, tournamentId: 't', pair1Id: `${id}-a`, pair2Id: `${id}-b`, score: emptyScore, status, stage: 'group',
    groupId: 'g1', round: 1, createdAt: NOW, ...(courtIdValue ? { courtId: courtIdValue } : {}), ...overrides,
  };
}
function group(id: string, courtIdValue?: string, tournamentId = 't'): Group {
  return { id, tournamentId, name: id, pairIds: [], matchIds: [], createdAt: NOW, ...(courtIdValue ? { courtId: courtIdValue } : {}) };
}

beforeEach(() => {
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  useCourtStore.setState({ courts: {} });
  useGroupStore.setState({ groups: {} });
  useMatchStore.setState({ matches: {} });
});

describe('deleting a court in Settings', () => {
  it('clears it from groups and not-yet-started matches, keeps live and finished matches as history', () => {
    useCourtStore.getState().createCourts('t', 2, ['Court 1', 'Court 2']);
    const gone = courtId('t', 'Court 1');
    const kept = courtId('t', 'Court 2');
    useGroupStore.setState({ groups: { g1: group('g1', gone), g2: group('g2', kept), other: group('other', gone, 'elsewhere') } });
    useMatchStore.setState({
      matches: {
        queued: match('queued', 'scheduled', gone),
        live: match('live', 'in_progress', gone),
        done: match('done', 'completed', gone),
        safe: match('safe', 'scheduled', kept),
      },
    });
    // A live match pins its court; this one only points at it, the court itself is free.
    reconcileCourtsByName('t', ['Court 2'], 1);

    const groups = useGroupStore.getState().groups;
    const matches = useMatchStore.getState().matches;
    expect(useCourtStore.getState().courts[gone]).toBeUndefined();
    expect('courtId' in groups.g1).toBe(false);
    expect(groups.g2.courtId).toBe(kept);
    expect(groups.other.courtId).toBe(gone); // another tournament's group is not ours to touch
    expect('courtId' in matches.queued).toBe(false);
    expect(matches.live.courtId).toBe(gone);
    expect(matches.done.courtId).toBe(gone);
    expect(matches.safe.courtId).toBe(kept);
  });

  it('writes nothing when no id dangles', () => {
    useCourtStore.getState().createCourts('t', 1, ['Court 1']);
    useGroupStore.setState({ groups: { g1: group('g1', courtId('t', 'Court 1')) } });
    useMatchStore.setState({ matches: { m: match('m', 'scheduled', courtId('t', 'Court 1')) } });
    const groupsBefore = useGroupStore.getState().groups;
    const matchesBefore = useMatchStore.getState().matches;
    expect(clearDanglingCourtIds('t')).toBe(0);
    expect(useGroupStore.getState().groups).toBe(groupsBefore);
    expect(useMatchStore.getState().matches).toBe(matchesBefore);
  });

  it('re-saving categories repairs ids left dangling by an earlier save', () => {
    const parentId = useTournamentStore.getState().createTournament({
      name: 'Autumn', date: '2026-10-31', venue: 'Hall', numberOfCourts: 2, eventMode: 'tourny_style', format: 'pool_to_bracket',
      settings: { pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 0, knockoutFormat: 'bracket' },
    });
    const categories: CategoryConfig[] = [{ id: 'md', name: "Men's Doubles", isActive: true, format: 'pool_to_bracket', numberOfCourts: 2, courtNames: ['Court 1', 'Court 2'] }];
    useTournamentStore.getState().updateTournament(parentId, { tournyStyleEnabled: true, tournyStyleCategories: categories });
    reconcileChildTournaments(parentId, categories);
    const child = useTournamentStore.getState().getChildTournaments(parentId)[0];
    useGroupStore.setState({ groups: { g1: group('g1', 'deleted-court', child.id) } });
    useMatchStore.setState({ matches: { m: match('m', 'scheduled', 'deleted-court', { tournamentId: child.id }) } });

    reconcileChildTournaments(parentId, categories);

    expect('courtId' in useGroupStore.getState().groups.g1).toBe(false);
    expect('courtId' in useMatchStore.getState().matches.m).toBe(false);
  });
});

describe('court helpers for game-day suggestions', () => {
  const courtById = new Map([['c1', {}], ['c2', {}]]);

  it('resolves own court, then the group court, and treats a deleted court as unassigned', () => {
    const groups = { g1: { courtId: 'c2' }, g2: { courtId: 'deleted' } };
    expect(resolveMatchCourtId({ courtId: 'c1', groupId: 'g1' }, courtById, groups)).toBe('c1');
    expect(resolveMatchCourtId({ courtId: 'deleted', groupId: 'g1' }, courtById, groups)).toBe('c2');
    expect(resolveMatchCourtId({ courtId: 'deleted', groupId: 'g2' }, courtById, groups)).toBeUndefined();
    expect(resolveMatchCourtId({ courtId: 'deleted' }, courtById, groups)).toBeUndefined();
  });

  it('busy pairs are the ones in a live match', () => {
    const busy = getBusyPairIds([match('a', 'in_progress', 'c1'), match('b', 'scheduled', 'c1'), match('c', 'completed', 'c1')]);
    expect([...busy].sort()).toEqual(['a-a', 'a-b']);
  });

  it('a group court is claimed only while that group still has matches to start', () => {
    const groups = { g1: { courtId: 'c1' }, g2: { courtId: 'c2' } };
    const matches = [match('a', 'scheduled', undefined, { groupId: 'g1' }), match('b', 'completed', undefined, { groupId: 'g2' })];
    expect([...getClaimedGroupCourtIds(matches, groups)]).toEqual(['c1']);
    expect([...getClaimedGroupCourtIds(matches, groups, 'g1')]).toEqual([]);
  });
});
