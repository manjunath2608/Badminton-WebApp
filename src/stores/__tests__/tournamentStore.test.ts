import { describe, it, expect, beforeEach } from 'vitest';
import { useTournamentStore } from '../tournamentStore';

describe('tournamentStore', () => {
  beforeEach(() => {
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  });

  it('creates a tournament and returns an id', () => {
    const id = useTournamentStore.getState().createTournament({
      name: 'Test Tournament',
      date: '2026-03-15',
      venue: 'City Hall',
      numberOfCourts: 2,
      settings: {
        pointsPerSet: 21,
        numberOfSets: 3,
        deuceRule: 'standard',
        pairsAdvancingPerGroup: 1,
        thirdPlacePlayoff: true,
      },
    });

    expect(id).toBeDefined();
    expect(typeof id).toBe('string');
    const t = useTournamentStore.getState().tournaments[id];
    expect(t.name).toBe('Test Tournament');
    expect(t.status).toBe('setup');
    expect(t.venue).toBe('City Hall');
    expect(t.numberOfCourts).toBe(2);
  });

  it('sets active tournament on create', () => {
    const id = useTournamentStore.getState().createTournament({
      name: 'Active Test',
      date: '2026-03-15',
      venue: '',
      numberOfCourts: 1,
      settings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false },
    });

    expect(useTournamentStore.getState().activeTournamentId).toBe(id);
  });

  it('updates a tournament', () => {
    const id = useTournamentStore.getState().createTournament({
      name: 'Before',
      date: '2026-01-01',
      venue: '',
      numberOfCourts: 1,
      settings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false },
    });

    useTournamentStore.getState().updateTournament(id, { name: 'After', venue: 'Updated Hall' });
    const t = useTournamentStore.getState().tournaments[id];
    expect(t.name).toBe('After');
    expect(t.venue).toBe('Updated Hall');
  });

  it('deletes a tournament', () => {
    const id = useTournamentStore.getState().createTournament({
      name: 'To Delete',
      date: '2026-01-01',
      venue: '',
      numberOfCourts: 1,
      settings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false },
    });

    expect(useTournamentStore.getState().tournaments[id]).toBeDefined();
    useTournamentStore.getState().deleteTournament(id);
    expect(useTournamentStore.getState().tournaments[id]).toBeUndefined();
  });

  it('clears active tournament when deleted', () => {
    const id = useTournamentStore.getState().createTournament({
      name: 'Active Delete',
      date: '2026-01-01',
      venue: '',
      numberOfCourts: 1,
      settings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false },
    });

    expect(useTournamentStore.getState().activeTournamentId).toBe(id);
    useTournamentStore.getState().deleteTournament(id);
    expect(useTournamentStore.getState().activeTournamentId).toBeNull();
  });

  it('changes tournament status', () => {
    const id = useTournamentStore.getState().createTournament({
      name: 'Status Test',
      date: '2026-01-01',
      venue: '',
      numberOfCourts: 1,
      settings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: false },
    });

    useTournamentStore.getState().setTournamentStatus(id, 'group_stage');
    expect(useTournamentStore.getState().tournaments[id].status).toBe('group_stage');
  });

  it('duplicates a tournament with new settings', () => {
    const originalId = useTournamentStore.getState().createTournament({
      name: 'Original',
      date: '2026-01-01',
      venue: 'Original Venue',
      numberOfCourts: 3,
      settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true, killGamePoints: 5 },
    });

    const newId = useTournamentStore.getState().duplicateTournament(originalId, 'Copy of Original');
    expect(newId).toBeDefined();
    expect(newId).not.toBe(originalId);

    const copy = useTournamentStore.getState().tournaments[newId!];
    expect(copy.name).toBe('Copy of Original');
    expect(copy.venue).toBe('Original Venue');
    expect(copy.numberOfCourts).toBe(3);
    expect(copy.settings.killGamePoints).toBe(5);
    expect(copy.status).toBe('registration');
  });

  it('duplicates Tourny Style category lanes so the copy can go straight to teams', () => {
    const categories = [
      { id: 'cat-men', name: "Men's Doubles", isActive: true },
      { id: 'cat-mixed', name: 'Mixed Doubles', isActive: true },
    ];
    const originalId = useTournamentStore.getState().createTournament({
      name: 'Tourny Style Original',
      date: '2026-01-01',
      venue: 'Original Venue',
      numberOfCourts: 3,
      eventMode: 'tourny_style',
      format: 'pool_to_bracket',
      settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    });

    useTournamentStore.getState().updateTournament(originalId, {
      tournyStyleEnabled: true,
      tournyStyleCategories: categories,
    });
    useTournamentStore.getState().createChildTournaments(originalId, categories);

    const newId = useTournamentStore.getState().duplicateTournament(originalId, 'Copy of Tourny Style');
    expect(newId).toBeDefined();

    const copy = useTournamentStore.getState().tournaments[newId!];
    const copyChildren = useTournamentStore.getState().getChildTournaments(newId!);
    expect(copy.tournyStyleEnabled).toBe(true);
    expect(copy.childTournamentIds).toHaveLength(2);
    expect(copyChildren.map(child => child.categoryLabel)).toEqual(["Men's Doubles", 'Mixed Doubles']);
  });

  it('creates Tourny Style child lanes with category-specific rules, courts, and time windows', () => {
    const categories = [
      {
        id: 'cat-wd',
        name: "Women's Doubles",
        isActive: true,
        startTime: '10:00',
        endTime: '13:00',
        format: 'pool_to_bracket' as const,
        numberOfCourts: 1,
        courtNames: ['Court 1'],
        settings: {
          pointsPerSet: 21,
          numberOfSets: 2,
          allowMatchDraws: true,
          deuceRule: 'standard' as const,
          deuceCap: 25,
          numberOfGroups: 1,
          pairsAdvancingPerGroup: 2,
          knockoutFormat: 'bracket' as const,
          knockoutSettings: {
            pointsPerSet: 21,
            numberOfSets: 3,
            deuceRule: 'standard' as const,
            deuceCap: 25,
          },
        },
      },
      {
        id: 'cat-md',
        name: "Men's Doubles",
        isActive: true,
        format: 'pool_to_bracket' as const,
        numberOfCourts: 4,
        settings: {
          pointsPerSet: 15,
          numberOfSets: 2,
          allowMatchDraws: true,
          deuceRule: 'standard' as const,
          deuceCap: 21,
          numberOfGroups: 3,
          pairsAdvancingPerGroup: 1,
        },
      },
    ];
    const parentId = useTournamentStore.getState().createTournament({
      name: 'Summer Open',
      date: '2026-06-07',
      startsAt: '2026-06-07T09:00:00',
      endsAt: '2026-06-07T17:00:00',
      venue: 'Main Hall',
      numberOfCourts: 5,
      eventMode: 'tourny_style',
      format: 'pool_to_bracket',
      settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    });

    useTournamentStore.getState().createChildTournaments(parentId, categories);
    const children = useTournamentStore.getState().getChildTournaments(parentId);
    const wd = children.find(child => child.categoryId === 'cat-wd');
    const md = children.find(child => child.categoryId === 'cat-md');

    expect(wd?.startsAt).toBe('2026-06-07T10:00:00');
    expect(wd?.endsAt).toBe('2026-06-07T13:00:00');
    expect(wd?.numberOfCourts).toBe(1);
    expect(wd?.settings.pointsPerSet).toBe(21);
    expect(wd?.settings.numberOfSets).toBe(2);
    expect(wd?.settings.deuceCap).toBe(25);
    expect(wd?.settings.numberOfGroups).toBe(1);
    expect(wd?.settings.pairsAdvancingPerGroup).toBe(2);
    expect(wd?.settings.knockoutSettings?.numberOfSets).toBe(3);

    expect(md?.numberOfCourts).toBe(4);
    expect(md?.settings.pointsPerSet).toBe(15);
    expect(md?.settings.numberOfSets).toBe(2);
    expect(md?.settings.deuceCap).toBe(21);
    expect(md?.settings.numberOfGroups).toBe(3);
  });

  it('returns null when duplicating non-existent tournament', () => {
    const result = useTournamentStore.getState().duplicateTournament('nonexistent', 'Copy');
    expect(result).toBeNull();
  });
});
