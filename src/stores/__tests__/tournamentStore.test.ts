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
    expect(copy.status).toBe('setup');
  });

  it('returns null when duplicating non-existent tournament', () => {
    const result = useTournamentStore.getState().duplicateTournament('nonexistent', 'Copy');
    expect(result).toBeNull();
  });
});
