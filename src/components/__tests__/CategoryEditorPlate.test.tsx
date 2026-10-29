import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CategoryEditor } from '../CategoryEditor';
import type { CategoryConfig, TournamentSettings } from '../../types';

const defaults: TournamentSettings = {
  pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true,
  numberOfGroups: 2, knockoutFormat: 'bracket',
  knockoutSettings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', plateEnabled: true, plateLabel: 'Silver' },
};

function renderEditor(initial: CategoryConfig[], teamCounts?: Record<string, number>) {
  function Harness() {
    const [categories, setCategories] = useState(initial);
    return (
      <>
        <CategoryEditor categories={categories} onChange={setCategories} defaultFormat="pool_to_bracket" defaultSettings={defaults} defaultCourtCount={2} defaultCourtNames={['Court 1', 'Court 2']} teamCounts={teamCounts} />
        <output data-testid="categories">{JSON.stringify(categories)}</output>
      </>
    );
  }
  return render(<Harness />);
}
const current = (): CategoryConfig[] => JSON.parse(screen.getByTestId('categories').textContent || '[]');

describe('CategoryEditor plate settings', () => {
  afterEach(cleanup);

  it('shows the event default as inherited and a preview from the category team count', () => {
    renderEditor([{ id: 'c1', name: 'Open', isActive: true, format: 'pool_to_bracket' }], { c1: 8 });
    fireEvent.click(screen.getByLabelText('Open category lane'));
    expect(screen.getByRole('switch', { name: /plate bracket for teams/i }).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText(/bracket name/i) as HTMLInputElement).value).toBe('Silver');
    expect(screen.getByTestId('plate-c1-preview').textContent).toMatch(/4 teams in the main bracket, 4 in the Silver/);
  });

  it('writes an explicit plateEnabled:false so the category can override the event', () => {
    renderEditor([{ id: 'c1', name: 'Open', isActive: true, format: 'pool_to_bracket' }]);
    fireEvent.click(screen.getByLabelText('Open category lane'));
    fireEvent.click(screen.getByRole('switch', { name: /plate bracket for teams/i }));
    const ks = current()[0].settings?.knockoutSettings;
    expect(ks?.plateEnabled).toBe(false);
    expect(ks?.pointsPerSet).toBe(21);
  });

  it('keeps plate fields when other knockout settings are edited, and stores scope and third place', () => {
    renderEditor([{ id: 'c1', name: 'Open', isActive: true, format: 'pool_to_bracket', settings: { knockoutSettings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', plateEnabled: true } } }]);
    fireEvent.click(screen.getByLabelText('Open category lane'));
    fireEvent.click(screen.getByLabelText(/only the next group places/i));
    fireEvent.click(screen.getByRole('switch', { name: /third-place match in the silver/i }));
    fireEvent.change(screen.getByLabelText(/knockout points/i), { target: { value: '15' } });
    expect(current()[0].settings?.knockoutSettings).toMatchObject({
      pointsPerSet: 15, plateEnabled: true, plateMaxRank: 4, plateThirdPlacePlayoff: false,
    });
  });

  it('does not offer the plate for a final pool', () => {
    renderEditor([{ id: 'c1', name: 'Open', isActive: true, format: 'pool_to_bracket', settings: { knockoutFormat: 'round_robin_points' } }]);
    fireEvent.click(screen.getByLabelText('Open category lane'));
    expect(screen.queryByRole('switch', { name: /plate bracket for teams/i })).toBeNull();
  });
});
