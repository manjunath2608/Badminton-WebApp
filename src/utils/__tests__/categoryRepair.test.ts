import { beforeEach, describe, expect, it } from 'vitest';
import { useCourtStore } from '../../stores/courtStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { isPlateEnabled } from '../plateBracket';
import { reconcileChildTournaments, reconcileCourtsByName } from '../tournamentActions';
import type { CategoryConfig, TournamentSettings } from '../../types';

const plateOn = { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' as const, plateEnabled: true, plateLabel: '3rd place', plateMaxRank: 4 };
const rules: Partial<TournamentSettings> = { pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, knockoutFormat: 'bracket', knockoutSettings: plateOn };
const names = (...n: number[]) => n.map((i) => `Court ${i}`);
const courtNames = (tid: string) => useCourtStore.getState().getCourtsByTournament(tid).map((c) => c.name).sort();
const courtId = (tid: string, name: string) => useCourtStore.getState().getCourtsByTournament(tid).find((c) => c.name === name)?.id;

function setup() {
  const parentId = useTournamentStore.getState().createTournament({
    name: 'Autumn', date: '2026-10-31', venue: 'Hall', numberOfCourts: 10, eventMode: 'tourny_style', format: 'pool_to_bracket',
    settings: { pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 0, knockoutFormat: 'bracket' },
  });
  const categories: CategoryConfig[] = [
    { id: 'md', name: "Men's Doubles", isActive: true, format: 'pool_to_bracket', numberOfCourts: 6, courtNames: names(1, 2, 3, 4, 5, 10), settings: rules },
    { id: 'xd', name: 'Mixed Doubles', isActive: true, format: 'pool_to_bracket', numberOfCourts: 3, courtNames: names(7, 8, 9), settings: rules },
  ];
  useTournamentStore.getState().updateTournament(parentId, { tournyStyleEnabled: true, tournyStyleCategories: categories });
  reconcileChildTournaments(parentId, categories);
  const kids = Object.fromEntries(useTournamentStore.getState().getChildTournaments(parentId).map((c) => [c.categoryId, c.id]));
  return { parentId, categories, md: kids.md, xd: kids.xd };
}

describe('repairing a category that was saved as a standalone event', () => {
  beforeEach(() => {
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    useCourtStore.setState({ courts: {} });
  });

  it('re-saving the event restores the bracket and lower tier and keeps the courts groups sit on', () => {
    const { parentId, categories, md } = setup();
    const court2 = courtId(md, 'Court 2');
    expect(court2).toBeTruthy();

    // What the live data looked like: the category's own setup page forced a round-robin knockout
    // (odd court count), dropped the lower tier, stamped an event mode and grew the court list.
    const broken = useTournamentStore.getState().tournaments[md];
    useTournamentStore.getState().updateTournament(md, {
      eventMode: 'shuttle_smashers',
      numberOfCourts: 9,
      settings: { ...broken.settings, knockoutFormat: 'round_robin_points', knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' } },
    });
    useCourtStore.getState().createCourts(md, 3, names(7, 8, 9));
    expect(isPlateEnabled(useTournamentStore.getState().tournaments[md])).toBe(false);

    reconcileChildTournaments(parentId, categories);

    const fixed = useTournamentStore.getState().tournaments[md];
    expect(fixed.settings.knockoutFormat).toBe('bracket');
    expect(isPlateEnabled(fixed)).toBe(true);
    expect(fixed.settings.knockoutSettings?.plateMaxRank).toBe(4);
    expect(fixed.eventMode).toBeUndefined();
    expect(fixed.numberOfCourts).toBe(6);
    expect(courtNames(md)).toEqual(names(1, 10, 2, 3, 4, 5));
    expect(useCourtStore.getState().getCourtsByTournament(md)).toHaveLength(6);
    // same record, so group B's matches still point at a court that exists
    expect(courtId(md, 'Court 2')).toBe(court2);
  });
});

describe('reconcileCourtsByName', () => {
  beforeEach(() => useCourtStore.setState({ courts: {} }));

  it('keeps courts by name, adds missing ones, removes dropped ones', () => {
    useCourtStore.getState().createCourts('t', 3, names(1, 2, 3));
    const keep = courtId('t', 'Court 2');
    reconcileCourtsByName('t', names(2), 1);
    expect(courtNames('t')).toEqual(names(2));
    expect(courtId('t', 'Court 2')).toBe(keep);
    reconcileCourtsByName('t', names(2, 4, 5), 3);
    expect(courtNames('t')).toEqual(names(2, 4, 5));
    expect(courtId('t', 'Court 2')).toBe(keep);
  });

  it('a renamed court keeps its record, so its groups stay on it', () => {
    useCourtStore.getState().createCourts('t', 3, names(1, 2, 3));
    const court2 = courtId('t', 'Court 2');
    reconcileCourtsByName('t', ['Court 1', 'Centre', 'Court 3'], 3);
    expect(courtNames('t')).toEqual(['Centre', 'Court 1', 'Court 3']);
    expect(courtId('t', 'Centre')).toBe(court2);
  });

  it('never removes a court with a live match on it', () => {
    useCourtStore.getState().createCourts('t', 2, names(1, 2));
    useCourtStore.getState().updateCourtStatus(courtId('t', 'Court 1')!, 'in_use');
    reconcileCourtsByName('t', names(2), 1);
    expect(courtNames('t')).toEqual(names(1, 2));
  });

  it('fills unnamed slots with default names', () => {
    reconcileCourtsByName('t', [], 2);
    expect(courtNames('t')).toEqual(names(1, 2));
  });
});
