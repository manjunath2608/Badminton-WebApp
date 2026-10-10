import { beforeEach, describe, expect, it } from 'vitest';
import type { KnockoutBracket, Match, Tournament } from '../../types';
import { sanitizeMatch, sanitizeTournament } from '../../hooks/useFirebaseSync';
import { buildPublicTournamentSnapshot } from '../publicTournamentSnapshot';
import { useTournamentStore } from '../../stores/tournamentStore';

const plate: KnockoutBracket = {
  id: 'pb', tournamentId: 't1', createdAt: 'x',
  slots: [
    { id: 's0', stage: 'semifinal', position: 0, matchId: 'pm0', pair1Id: 'a', pair2Id: 'b' },
    { id: 's1', stage: 'final', position: 0, matchId: 'pm1', pair1Source: { stage: 'semifinal', position: 0, result: 'winner' } },
  ],
};
const main: KnockoutBracket = { ...plate, id: 'mb', slots: [{ id: 'm0', stage: 'final', position: 0, matchId: 'mm0' }] };

const tournament = (overrides: Partial<Tournament> = {}): Tournament => ({
  id: 't1', name: 'T', date: '2026-05-01', venue: 'V', numberOfCourts: 2, status: 'knockout',
  settings: {
    pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true,
    knockoutSettings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', plateEnabled: true, plateLabel: 'Bowl', plateMaxRank: 4 },
  },
  createdAt: 'x', updatedAt: 'x', knockoutBracket: main, plateBracket: plate, ...overrides,
});

const plateMatch = (): Match => ({
  id: 'pm0', tournamentId: 't1', pair1Id: 'a', pair2Id: 'b', status: 'scheduled', stage: 'semifinal', bracket: 'plate',
  score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false },
  createdAt: 'x',
});

describe('Firebase round trip', () => {
  it('restores plateBracket.slots from a Firebase object and keeps settings', () => {
    const asFirebase = {
      ...tournament(),
      knockoutBracket: { ...main, slots: { 0: main.slots[0] } },
      plateBracket: { ...plate, slots: { 0: plate.slots[0], 1: plate.slots[1] } },
    };
    const result = sanitizeTournament(asFirebase) as Tournament;
    expect(Array.isArray(result.plateBracket!.slots)).toBe(true);
    expect(result.plateBracket!.slots).toHaveLength(2);
    expect(Array.isArray(result.knockoutBracket!.slots)).toBe(true);
    expect(result.settings.knockoutSettings).toMatchObject({ plateEnabled: true, plateLabel: 'Bowl', plateMaxRank: 4 });
  });

  it('defaults a plateBracket without slots to an empty array and leaves absent plate absent', () => {
    expect((sanitizeTournament({ ...tournament(), plateBracket: { id: 'x', tournamentId: 't1', createdAt: 'x' } }) as Tournament).plateBracket!.slots).toEqual([]);
    const { plateBracket: _omit, ...legacy } = tournament();
    void _omit;
    expect('plateBracket' in (sanitizeTournament(legacy) as object)).toBe(false);
  });

  it('keeps match.bracket through sanitizeMatch', () => {
    const result = sanitizeMatch(plateMatch()) as Match;
    expect(result.bracket).toBe('plate');
    expect(result.stage).toBe('semifinal');
  });
});

describe('public snapshot', () => {
  it('carries plate matches, the plate bracket and plate settings', () => {
    const snapshot = buildPublicTournamentSnapshot(
      't1', { t1: tournament() }, {}, { pm0: plateMatch() }, {}, {}, {}, 'now'
    )!;
    expect(snapshot.matches.pm0.bracket).toBe('plate');
    expect(snapshot.tournaments.t1.plateBracket?.slots).toHaveLength(2);
    expect(snapshot.tournaments.t1.settings.knockoutSettings?.plateLabel).toBe('Bowl');
  });
});

describe('tournamentStore plate handling', () => {
  beforeEach(() => useTournamentStore.setState({ tournaments: {}, activeTournamentId: null }));

  it('clearing the knockout bracket also clears the plate bracket', () => {
    useTournamentStore.setState({ tournaments: { t1: tournament() } });
    useTournamentStore.getState().updateTournament('t1', { knockoutBracket: undefined });
    const t = useTournamentStore.getState().tournaments.t1;
    expect(t.knockoutBracket).toBeUndefined();
    expect(t.plateBracket).toBeUndefined();
  });

  it('other updates leave the plate bracket alone', () => {
    useTournamentStore.setState({ tournaments: { t1: tournament() } });
    useTournamentStore.getState().updateTournament('t1', { name: 'Renamed' });
    expect(useTournamentStore.getState().tournaments.t1.plateBracket).toBeDefined();
  });

  it('duplicating keeps the plate settings but starts without brackets', () => {
    useTournamentStore.setState({ tournaments: { t1: tournament() } });
    const id = useTournamentStore.getState().duplicateTournament('t1', 'Copy')!;
    const copy = useTournamentStore.getState().tournaments[id];
    expect(copy.settings.knockoutSettings).toMatchObject({ plateEnabled: true, plateLabel: 'Bowl' });
    expect(copy.plateBracket).toBeUndefined();
    expect(copy.knockoutBracket).toBeUndefined();
  });

  it('Tourny Style children inherit plate settings from the parent', () => {
    const parentId = useTournamentStore.getState().createTournament({
      name: 'Parent', date: '2026-05-01', venue: 'V', numberOfCourts: 2,
      settings: tournament().settings,
    });
    const [childId] = useTournamentStore.getState().createChildTournaments(parentId, [
      { id: 'c1', label: 'Open', isActive: true } as never,
    ]);
    expect(useTournamentStore.getState().tournaments[childId].settings.knockoutSettings)
      .toMatchObject({ plateEnabled: true, plateLabel: 'Bowl', plateMaxRank: 4 });
  });
});
