import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { RegistrationSetupPanel } from '../RegistrationSetupPanel';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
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

function renderPanel(tournament: Tournament, props: Partial<React.ComponentProps<typeof RegistrationSetupPanel>> = {}) {
  useTournamentStore.setState({
    tournaments: { [tournament.id]: tournament },
    activeTournamentId: tournament.id,
  });

  return render(
    <MemoryRouter>
      <RegistrationSetupPanel tournament={tournament} totalPairs={4} checkedInCount={2} {...props} />
    </MemoryRouter>,
  );
}

describe('RegistrationSetupPanel', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    useCourtStore.setState({ courts: {} });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    localStorage.clear();
  });

  it('keeps setup details visible on the registration screen', () => {
    renderPanel(makeTournament());

    expect(screen.getByText('Setup & Teams')).toBeTruthy();
    expect(screen.getByText(/Pool Play/)).toBeTruthy();
    expect(screen.getByText('3 courts')).toBeTruthy();
    expect(screen.getByText('2/4 checked in')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Edit setup/i })).toBeTruthy();
  });

  it('opens inline setup controls before groups are generated', () => {
    renderPanel(makeTournament());

    fireEvent.click(screen.getByRole('button', { name: /Edit setup/i }));

    expect(screen.getByText('Core setup')).toBeTruthy();
    expect(screen.getByText('Tournament Format')).toBeTruthy();
    expect(screen.getByText('Teams Advancing')).toBeTruthy();
    expect(screen.getByText('3rd place always awarded')).toBeTruthy();
  });

  it('locks inline setup edits after group data exists', () => {
    const tournament = makeTournament();
    useGroupStore.setState({
      groups: {
        'group-1': {
          id: 'group-1',
          tournamentId: tournament.id,
          name: 'A',
          pairIds: [],
          matchIds: [],
          createdAt: '2026-05-01T10:00:00.000Z',
        },
      },
    });

    renderPanel(tournament);

    expect(screen.queryByRole('button', { name: /Edit setup/i })).toBeNull();
    expect(screen.getByText(/Setup edits lock once groups or matches exist/i)).toBeTruthy();
  });
});
