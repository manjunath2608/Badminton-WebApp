import { beforeEach, describe, expect, it } from 'vitest';
import { useTournamentStore } from '../tournamentStore';
import { isPlateEnabled, getPlateLabel } from '../../utils/plateBracket';
import type { CategoryConfig, TournamentSettings } from '../../types';

const ko = (extra: Record<string, unknown> = {}) => ({ pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard' as const, ...extra });
const base = (knockoutSettings?: TournamentSettings['knockoutSettings']): TournamentSettings => ({
  pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 2,
  knockoutFormat: 'bracket', ...(knockoutSettings ? { knockoutSettings } : {}),
});

function createChildren(parentKo: TournamentSettings['knockoutSettings'], categories: CategoryConfig[]) {
  const parentId = useTournamentStore.getState().createTournament({
    name: 'Open', date: '2026-06-07', venue: 'Hall', numberOfCourts: 4, eventMode: 'tourny_style', format: 'pool_to_bracket',
    settings: base(parentKo),
  });
  useTournamentStore.getState().createChildTournaments(parentId, categories);
  return Object.fromEntries(useTournamentStore.getState().getChildTournaments(parentId).map((c) => [c.categoryId, c]));
}

describe('plate settings inheritance for category children', () => {
  beforeEach(() => useTournamentStore.setState({ tournaments: {}, activeTournamentId: null }));

  it('inherits the event plate settings when the category sets none', () => {
    const kids = createChildren(ko({ plateEnabled: true, plateLabel: 'Silver', plateMaxRank: 4 }), [
      { id: 'a', name: 'A', isActive: true, format: 'pool_to_bracket' },
    ]);
    expect(isPlateEnabled(kids.a)).toBe(true);
    expect(getPlateLabel(kids.a)).toBe('Silver');
    expect(kids.a.settings.knockoutSettings?.plateMaxRank).toBe(4);
  });

  it('lets a category override: explicit off wins, own label and third-place choice win', () => {
    const kids = createChildren(ko({ plateEnabled: true, plateLabel: 'Silver' }), [
      { id: 'off', name: 'Off', isActive: true, format: 'pool_to_bracket', settings: { knockoutSettings: { plateEnabled: false } } },
      { id: 'own', name: 'Own', isActive: true, format: 'pool_to_bracket', settings: { knockoutSettings: { plateLabel: 'Bowl', plateThirdPlacePlayoff: false } } },
    ]);
    expect(isPlateEnabled(kids.off)).toBe(false);
    expect(isPlateEnabled(kids.own)).toBe(true);
    expect(getPlateLabel(kids.own)).toBe('Bowl');
    expect(kids.own.settings.knockoutSettings?.plateThirdPlacePlayoff).toBe(false);
  });

  it('lets a category switch the plate on when the event has it off', () => {
    const kids = createChildren(ko(), [
      { id: 'on', name: 'On', isActive: true, format: 'pool_to_bracket', settings: { knockoutSettings: { plateEnabled: true } } },
      { id: 'none', name: 'None', isActive: true, format: 'pool_to_bracket' },
    ]);
    expect(isPlateEnabled(kids.on)).toBe(true);
    expect(isPlateEnabled(kids.none)).toBe(false);
  });
});
