import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useToastStore } from '../../stores/toastStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';
import { TournamentSetupPage } from '../TournamentSetupPage';

function seed(overrides: Partial<Tournament> = {}) {
  const t: Tournament = {
    id: 't1', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 2, status: 'setup',
    format: 'pool_to_bracket', eventMode: 'shuttle_smashers',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 2, knockoutFormat: 'bracket' },
    createdAt: '2026-05-01T00:00:00.000Z', updatedAt: '2026-05-01T00:00:00.000Z', ...overrides,
  };
  useTournamentStore.setState({ tournaments: { t1: t }, activeTournamentId: 't1' });
}

function renderSetup() {
  // Plate settings live in the Format & rules accordion section, collapsed unless ?section=format names it.
  return render(
    <MemoryRouter initialEntries={['/tournament/t1/setup?section=format']}>
      <Routes><Route path="/tournament/:id/setup" element={<TournamentSetupPage />} /></Routes>
    </MemoryRouter>
  );
}

describe('TournamentSetupPage plate settings', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    useCourtStore.setState({ courts: {} });
    useToastStore.setState({ toasts: [] });
    localStorage.clear();
  });

  it('persists the plate toggle, label, scope and third-place choice on save', () => {
    seed();
    renderSetup();
    const toggle = screen.getByRole('switch', { name: /plate bracket for teams that don't qualify/i });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    fireEvent.change(screen.getByLabelText(/bracket name/i), { target: { value: 'Silver' } });
    fireEvent.click(screen.getByLabelText(/only the next group places/i));
    fireEvent.click(screen.getByRole('switch', { name: /third-place match in the silver/i }));
    fireEvent.click(screen.getByRole('button', { name: /save settings/i }));

    const ks = useTournamentStore.getState().tournaments.t1.settings.knockoutSettings;
    expect(ks).toMatchObject({ plateEnabled: true, plateLabel: 'Silver', plateMaxRank: 4, plateThirdPlacePlayoff: false });
  });

  it('loads saved plate settings back into the form and keeps them across a re-save', () => {
    seed({
      settings: {
        pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 2, knockoutFormat: 'bracket',
        knockoutSettings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', plateEnabled: true, plateLabel: 'Bowl' },
      },
    });
    renderSetup();
    expect(screen.getByRole('switch', { name: /plate bracket for teams/i }).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByLabelText(/bracket name/i) as HTMLInputElement).value).toBe('Bowl');
    fireEvent.click(screen.getByRole('button', { name: /save settings/i }));
    expect(useTournamentStore.getState().tournaments.t1.settings.knockoutSettings).toMatchObject({ plateEnabled: true, plateLabel: 'Bowl' });
  });

  it('shows a live preview of main vs plate teams from the planned groups and registered teams', () => {
    seed();
    usePairStore.setState({
      pairs: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`p${i}`, {
        id: `p${i}`, teamName: `Team ${i}`, tournamentId: 't1', isActive: true, createdAt: 'x',
        player1: { id: `a${i}`, name: 'A' }, player2: { id: `b${i}`, name: 'B' },
      }])),
    });
    renderSetup();
    fireEvent.click(screen.getByRole('switch', { name: /plate bracket for teams/i }));
    const preview = screen.getByTestId('plate-preview');
    expect(preview.textContent).toMatch(/4 teams in the main bracket, 4 in the Plate/);
  });
});
