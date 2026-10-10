import { describe, expect, it } from 'vitest';
import { getBracketTitle, getMatchStageLabel } from '../matchStageLabel';
import type { Tournament } from '../../types';

const t = (label?: string) => ({ settings: { knockoutSettings: label ? { plateLabel: label } : undefined } }) as unknown as Tournament;

describe('getMatchStageLabel', () => {
  it('leaves main matches on the normal stage name', () => {
    expect(getMatchStageLabel({ stage: 'semifinal' }, t())).toBe('Semi-Final');
    expect(getMatchStageLabel({ stage: 'final', bracket: 'main' }, t('Silver'))).toBe('Final');
    expect(getMatchStageLabel({ stage: 'group' })).toBe('Group Stage');
  });

  it('prefixes plate matches with the default or custom label', () => {
    expect(getMatchStageLabel({ stage: 'semifinal', bracket: 'plate' }, t())).toBe('Plate Semi-Final');
    expect(getMatchStageLabel({ stage: 'third_place', bracket: 'plate' }, t('Silver'))).toBe('Silver 3rd Place');
    expect(getMatchStageLabel({ stage: 'final', bracket: 'plate' })).toBe('Plate Final');
    expect(getMatchStageLabel({ stage: 'final', bracket: 'plate' }, t('  '))).toBe('Plate Final');
  });

  it('titles brackets', () => {
    expect(getBracketTitle('main', t('Silver'))).toBe('Main bracket');
    expect(getBracketTitle('plate', t('Silver'))).toBe('Silver');
  });
});
