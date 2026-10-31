import { beforeEach, describe, expect, it } from 'vitest';
import { useTournamentStore } from '../tournamentStore';
import type { CategoryConfig, TournamentSettings } from '../../types';

// Real event: group = best of 3 to 15 no deuce; knockout = best of 3 to 21 no deuce.
const groupRules = (extra: Partial<TournamentSettings> = {}): TournamentSettings => ({
  pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true,
  numberOfGroups: 3, knockoutFormat: 'bracket', ...extra,
});

function createChildren(settings: TournamentSettings, categories: CategoryConfig[]) {
  const parentId = useTournamentStore.getState().createTournament({
    name: 'Open', date: '2026-10-31', venue: 'Hall', numberOfCourts: 4, eventMode: 'tourny_style', format: 'pool_to_bracket',
    settings,
  });
  useTournamentStore.getState().createChildTournaments(parentId, categories);
  return Object.fromEntries(useTournamentStore.getState().getChildTournaments(parentId).map((c) => [c.categoryId, c]));
}

describe('category knockout settings fall back to the group rules, not 1 set / standard', () => {
  beforeEach(() => useTournamentStore.setState({ tournaments: {}, activeTournamentId: null }));

  it('partly filled parent knockout settings keep the group set count and deuce rule', () => {
    const parentKo = { pointsPerSet: 21 } as unknown as TournamentSettings['knockoutSettings'];
    const kids = createChildren(groupRules({ knockoutSettings: parentKo }), [
      { id: 'md', name: "Men's Doubles", isActive: true, format: 'pool_to_bracket' },
    ]);
    expect(kids.md.settings.knockoutSettings).toMatchObject({ pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' });
  });

  it('a category that only enables the plate inherits its own group rules for the knockout', () => {
    const kids = createChildren(groupRules(), [
      {
        id: 'xd', name: 'Mixed Doubles', isActive: true, format: 'pool_to_bracket',
        settings: { pointsPerSet: 11, numberOfSets: 1, deuceRule: 'standard', deuceCap: 15, knockoutSettings: { plateEnabled: true } },
      },
    ]);
    expect(kids.xd.settings.knockoutSettings).toMatchObject({
      pointsPerSet: 11, numberOfSets: 1, deuceRule: 'standard', deuceCap: 15, plateEnabled: true,
    });
  });

  it('a kill-game group format carries its kill-game points when the knockout set count is inherited', () => {
    const kids = createChildren(groupRules({ numberOfSets: 2, killGamePoints: 5, knockoutSettings: { plateEnabled: true } as never }), [
      { id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' },
    ]);
    expect(kids.a.settings.knockoutSettings).toMatchObject({ numberOfSets: 2, killGamePoints: 5 });
  });

  it('explicit knockout values still win over the group rules', () => {
    const kids = createChildren(
      groupRules({ knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' } }),
      [
        { id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' },
        { id: 'b', name: 'B', isActive: true, format: 'pool_to_bracket', settings: { knockoutSettings: { numberOfSets: 1, deuceRule: 'standard' } } },
      ]
    );
    expect(kids.a.settings.knockoutSettings).toMatchObject({ pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' });
    expect(kids.a.settings.knockoutSettings?.deuceCap).toBeUndefined();
    expect(kids.b.settings.knockoutSettings).toMatchObject({ pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard' });
    expect(kids.b.settings.knockoutSettings?.deuceCap).toBeUndefined();
  });

  it('no knockout settings anywhere: nothing is invented', () => {
    const kids = createChildren(groupRules(), [{ id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' }]);
    expect(kids.a.settings.knockoutSettings).toBeUndefined();
  });
});

describe('a stale killGamePoints never survives into a best of 3 (group or knockout)', () => {
  beforeEach(() => useTournamentStore.setState({ tournaments: {}, activeTournamentId: null }));

  it('live Shuttle Smashers shape: best of 3 group + knockout, stale killGamePoints dropped', () => {
    const kids = createChildren(
      groupRules({ allowMatchDraws: false, killGamePoints: 3, knockoutSettings: { pointsPerSet: 15, numberOfSets: 2, deuceRule: 'standard' } }),
      [
        {
          id: 'md', name: "Men's Doubles", isActive: true, format: 'pool_to_bracket',
          settings: {
            pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', allowMatchDraws: false, killGamePoints: 3,
            knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce', deuceCap: 25, killGamePoints: 3, plateEnabled: true },
          } as never,
        },
      ]
    );
    expect(kids.md.settings.numberOfSets).toBe(3);
    expect(kids.md.settings.killGamePoints).toBeUndefined();
    expect(kids.md.settings.knockoutSettings).toMatchObject({ numberOfSets: 3, pointsPerSet: 21, plateEnabled: true });
    expect(kids.md.settings.knockoutSettings?.killGamePoints).toBeUndefined();
  });

  it('a best-of-3 knockout does not inherit the kill game of a 2-game group format', () => {
    const kids = createChildren(
      groupRules({ numberOfSets: 2, allowMatchDraws: false, killGamePoints: 5, knockoutSettings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' } }),
      [{ id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' }]
    );
    expect(kids.a.settings.killGamePoints).toBe(5);
    expect(kids.a.settings.knockoutSettings?.killGamePoints).toBeUndefined();
  });

  it('a best-of-3 group does not push its stale value into a knockout that inherits the set count', () => {
    const kids = createChildren(
      groupRules({ killGamePoints: 3, knockoutSettings: { plateEnabled: true } as never }),
      [{ id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' }]
    );
    expect(kids.a.settings.knockoutSettings).toMatchObject({ numberOfSets: 3 });
    expect(kids.a.settings.knockoutSettings?.killGamePoints).toBeUndefined();
  });

  it('2 games with draws keeps no kill game, and a 2-game no-draw group still defaults it to 3', () => {
    const draws = createChildren(groupRules({ numberOfSets: 2, allowMatchDraws: true, killGamePoints: 3 }), [
      { id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' },
    ]);
    expect(draws.a.settings.killGamePoints).toBeUndefined();
    const kill = createChildren(groupRules({ numberOfSets: 2, allowMatchDraws: false }), [
      { id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' },
    ]);
    expect(kill.a.settings.killGamePoints).toBe(3);
  });

  it('syncChildSettings repairs a child that was synced with the stale value', () => {
    const parentId = useTournamentStore.getState().createTournament({
      name: 'Open', date: '2026-10-31', venue: 'Hall', numberOfCourts: 4, eventMode: 'tourny_style', format: 'pool_to_bracket',
      settings: groupRules({ killGamePoints: 3 }),
    });
    const cats: CategoryConfig[] = [{ id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' }];
    useTournamentStore.getState().createChildTournaments(parentId, cats);
    const child = useTournamentStore.getState().getChildTournaments(parentId)[0];
    // Simulate old stored data: the child carries killGamePoints even though it is best of 3.
    useTournamentStore.getState().updateTournament(child.id, { settings: { ...child.settings, killGamePoints: 3 } });
    expect(useTournamentStore.getState().tournaments[child.id].settings.killGamePoints).toBe(3);
    useTournamentStore.getState().syncChildSettings(parentId);
    expect(useTournamentStore.getState().tournaments[child.id].settings.killGamePoints).toBeUndefined();
  });
});
