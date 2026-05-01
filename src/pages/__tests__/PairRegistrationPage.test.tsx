import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { PairRegistrationPage } from '../PairRegistrationPage';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  const now = '2026-05-01T10:00:00.000Z';
  return {
    id: 'tournament-1',
    name: 'Spring Cup',
    date: '2026-05-02',
    startsAt: '2026-05-02T09:00:00',
    endsAt: '2026-05-02T17:00:00',
    venue: 'Main Hall',
    numberOfCourts: 3,
    status: 'registration',
    format: 'pool_to_bracket',
    settings: {
      pointsPerSet: 21,
      numberOfSets: 3,
      deuceRule: 'standard',
      pairsAdvancingPerGroup: 1,
      thirdPlacePlayoff: true,
      numberOfGroups: 2,
      knockoutFormat: 'bracket',
    },
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function renderRegistrationPage(tournament: Tournament) {
  useTournamentStore.setState({
    tournaments: { [tournament.id]: tournament },
    activeTournamentId: tournament.id,
  });

  return render(
    <MemoryRouter initialEntries={[`/tournament/${tournament.id}/registration`]}>
      <Routes>
        <Route path="/tournament/:id/registration" element={<PairRegistrationPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('PairRegistrationPage', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useCourtStore.setState({ courts: {} });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    localStorage.clear();
  });

  it('blocks parent-level pair entry for Tourny Style until categories are configured', () => {
    renderRegistrationPage(makeTournament({ eventMode: 'tourny_style' }));

    expect(screen.getByText('Configure categories before registration')).toBeTruthy();
    expect(screen.getByText(/needs at least one active category lane/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Configure Categories/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Add Pair/i })).toBeNull();
  });
});
