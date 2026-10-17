import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useToastStore } from '../../stores/toastStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';
import { TournamentSetupPage } from '../TournamentSetupPage';

function seed(overrides: Partial<Tournament> = {}) {
  const t: Tournament = {
    id: 't1', name: 'Cup', date: '2026-11-02', venue: 'Hall', numberOfCourts: 2, status: 'registration',
    format: 'pool_to_bracket', eventMode: 'shuttle_smashers',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 2, knockoutFormat: 'bracket' },
    createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z', ...overrides,
  };
  useTournamentStore.setState({ tournaments: { t1: t }, activeTournamentId: 't1' });
}

function renderSetup() {
  return render(
    <MemoryRouter initialEntries={['/tournament/t1/setup']}>
      <Routes><Route path="/tournament/:id/setup" element={<TournamentSetupPage />} /></Routes>
    </MemoryRouter>
  );
}

describe('Advanced Settings: registration', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    useToastStore.setState({ toasts: [] });
    localStorage.clear();
  });

  it('lets the organizer change when registration closes and saves it', () => {
    seed();
    renderSetup();
    expect(screen.getByRole('heading', { name: 'Registration window' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Registration closes'), { target: { value: '2026-10-28T17:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save window' }));
    const saved = useTournamentStore.getState().tournaments.t1.registrationDeadlineAt;
    // 17:00 in Stockholm on 28 Oct 2026 (CET, UTC+1) is 16:00 UTC.
    expect(saved).toBe('2026-10-28T16:00:00.000Z');
  });

  it('offers the review-before-adding setting and the registration page content editor', () => {
    seed();
    renderSetup();
    expect(screen.getByLabelText(/review registrations before adding them/i)).toBeTruthy();
    expect(screen.getAllByText(/registration page content/i).length).toBeGreaterThan(0);
  });
});
