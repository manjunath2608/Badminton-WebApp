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
