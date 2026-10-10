import { describe, expect, it } from 'vitest';
import type { GroupStanding, Tournament } from '../../types';
import { getCutLineTies, getQualificationBadges } from '../groupQualification';

function row(pairId: string, rank: number, extra: Partial<GroupStanding> & { tieUnresolved?: boolean; tiedWithRank?: number } = {}): GroupStanding {
  return {
    pairId, teamName: pairId, played: 3, wins: 3 - rank + 1, losses: rank - 1, setsWon: 0, setsLost: 0, setDifference: 0,
    pointsFor: 0, pointsAgainst: 0, pointDifference: 0, rank, qualified: rank <= 2, ...extra,
  };
}
const standings = () => new Map([
  ['A', [row('A1', 1), row('A2', 2), row('A3', 3), row('A4', 4)]],
  ['B', [row('B1', 1), row('B2', 2), row('B3', 3), row('B4', 4)]],
]);
const tournament = (ks: Record<string, unknown> = {}) => ({
  format: 'pool_to_bracket',
  settings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, knockoutSettings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', ...ks } },
}) as unknown as Tournament;

describe('getQualificationBadges', () => {
  it('marks everybody outside the main knockout as Eliminated when the plate is off', () => {
    const badges = getQualificationBadges(tournament(), standings(), ['A', 'B'], 2);
    expect(badges.get('A1')).toEqual({ status: 'main', label: 'Qualified (main)' });
    expect(badges.get('B2')?.status).toBe('main');
    expect(badges.get('A3')).toEqual({ status: 'eliminated', label: 'Eliminated' });
  });

  it('labels plate teams with the plate label and keeps the rest eliminated under plateMaxRank', () => {
    const badges = getQualificationBadges(tournament({ plateEnabled: true, plateLabel: 'Silver', plateMaxRank: 3 }), standings(), ['A', 'B'], 2);
    expect(badges.get('A3')).toEqual({ status: 'plate', label: 'Silver bracket' });
    expect(badges.get('B3')?.status).toBe('plate');
    expect(badges.get('A4')?.status).toBe('eliminated');
    expect(badges.get('A1')?.label).toBe('Qualified (main)');
  });

  it('does not promise a plate that cannot be built (single group)', () => {
    const one = new Map([['A', standings().get('A')!]]);
    const badges = getQualificationBadges(tournament({ plateEnabled: true }), one, ['A'], 2);
    expect(badges.get('A3')?.status).toBe('eliminated');
  });

  it('excludes withdrawn teams so ranks close up', () => {
    const badges = getQualificationBadges(tournament(), standings(), ['A', 'B'], 2, { excludePairIds: ['A1'] });
    expect(badges.get('A3')?.status).toBe('main');
  });
});

describe('getCutLineTies', () => {
  it('flags an unresolved tie straddling the main cut', () => {
    const s = standings();
    s.set('A', [row('A1', 1), row('A2', 2, { tieUnresolved: true, tiedWithRank: 2 }), row('A3', 3, { tieUnresolved: true, tiedWithRank: 2 }), row('A4', 4)]);
    const ties = getCutLineTies(s, 2);
    expect(ties).toEqual([{ groupName: 'A', rank: 2, teamNames: ['A2', 'A3'], cut: 'main' }]);
  });

  it('ignores ties fully on one side of the cut and flags plate-cut ties', () => {
    const s = standings();
    s.set('A', [row('A1', 1, { tieUnresolved: true, tiedWithRank: 1 }), row('A2', 2, { tieUnresolved: true, tiedWithRank: 1 }), row('A3', 3), row('A4', 4)]);
    expect(getCutLineTies(s, 2)).toEqual([]);
    s.set('B', [row('B1', 1), row('B2', 2), row('B3', 3, { tieUnresolved: true, tiedWithRank: 3 }), row('B4', 4, { tieUnresolved: true, tiedWithRank: 3 })]);
    expect(getCutLineTies(s, 2, 3)).toEqual([{ groupName: 'B', rank: 3, teamNames: ['B3', 'B4'], cut: 'plate' }]);
    expect(getCutLineTies(s, 2)).toEqual([]);
  });
});
