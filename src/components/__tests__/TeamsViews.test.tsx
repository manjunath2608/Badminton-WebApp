import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PairRegistrationPage } from '../../pages/PairRegistrationPage';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { authWrapper } from '../../test/authHarness';
import type { Pair, Tournament } from '../../types';
import type { SoloRegistrationRequest } from '../../types/registrationRequest';
import type { UserRole } from '../../types/auth';

const NOW = '2026-10-01T00:00:00.000Z';

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1', name: 'Autumn Open', date: '2026-10-17', venue: 'Hall', numberOfCourts: 2, status: 'registration', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    registrationDeadlineAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    createdAt: NOW, updatedAt: NOW, ...overrides,
  } as Tournament;
}

function pair(id: string, overrides: Partial<Pair> = {}): Pair {
  return {
    id, teamName: id, tournamentId: 't1', isActive: true, createdAt: NOW,
    player1: { id: `${id}1`, name: `${id} One`, email: `${id}@example.com` },
    player2: { id: `${id}2`, name: `${id} Two` },
    ...overrides,
  };
}

const solo: SoloRegistrationRequest = {
  id: 's1', tournamentId: 't1', type: 'solo_registration', status: 'pending', teamName: 'Eve',
  player1: { name: 'Eve', email: 'eve@example.com' }, requester: { name: 'Eve', email: 'eve@example.com' },
  paymentStatus: 'unpaid', publicConsent: false, createdAt: NOW, updatedAt: NOW,
};

function renderTeams(role: UserRole, search = '') {
  useTournamentStore.setState({ tournaments: { t1: tournament() }, activeTournamentId: 't1' });
  usePairStore.setState({ pairs: { Alpha: pair('Alpha', { paymentStatus: 'paid' }), Bravo: pair('Bravo') } });
  useRegistrationRequestStore.setState({ requests: { s1: solo } });
  const Wrapper = authWrapper(role);
  return render(
    <MemoryRouter initialEntries={[`/tournament/t1/registration${search}`]}>
      <Wrapper>
        <Routes>
          <Route path="/tournament/:id/registration" element={<PairRegistrationPage />} />
        </Routes>
      </Wrapper>
    </MemoryRouter>,
  );
}

const pressed = (name: string | RegExp) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

afterEach(() => {
  cleanup();
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  usePairStore.setState({ pairs: {} });
  useGroupStore.setState({ groups: {} });
  useMatchStore.setState({ matches: {} });
  useRegistrationRequestStore.setState({ requests: {} });
  localStorage.clear();
});

describe('Teams page: Teams | Inbox views', () => {
  it('opens on Teams by default and shows the pending count on the Inbox tab', () => {
    renderTeams('editor');
    expect(pressed('Teams')).toBe('true');
    expect(pressed(/^Inbox/)).toBe('false');
    expect(screen.getByTestId('segment-count-inbox').textContent).toBe('1');
    expect(screen.getByText('Registered Pairs')).toBeTruthy();
  });

  it('?view=requests opens the Inbox on the Requests view', () => {
    renderTeams('editor', '?view=requests');
    expect(pressed(/^Inbox/)).toBe('true');
    expect(pressed(/^Requests/)).toBe('true');
    expect(screen.queryByText('Registered Pairs')).toBeNull();
  });

  it('?view=partners opens the Inbox on Looking for a partner', () => {
    renderTeams('editor', '?view=partners');
    expect(pressed(/^Inbox/)).toBe('true');
    expect(pressed('Looking for a partner')).toBe('true');
  });

  it('?view=teams stays on Teams, and the tabs switch views', () => {
    renderTeams('editor', '?view=teams');
    expect(pressed('Teams')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    expect(pressed(/^Inbox/)).toBe('true');
    expect(screen.queryByText('Registered Pairs')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Teams' }));
    expect(screen.getByText('Registered Pairs')).toBeTruthy();
  });

  it('keeps Auto Seed and Shuffle as visible buttons, and contacts behind the header overflow', () => {
    renderTeams('editor');
    expect(screen.getByRole('button', { name: /Auto Seed/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Shuffle/ })).toBeTruthy();
    expect(screen.queryByRole('group', { name: /Contact all teams/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Contacts & export' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('group', { name: /Contact all teams in this tournament/ })).toBeTruthy();
  });

  it('keeps each team\'s contacts collapsed until the Contacts disclosure is opened', () => {
    renderTeams('editor');
    expect(screen.queryByText('No contact details saved')).toBeNull();
    const [first] = screen.getAllByRole('button', { name: 'Contacts' });
    expect(first.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(first);
    expect(first.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByTestId('player-contact').length).toBe(2);
  });
});

describe('Teams page: registration strip and payments gating', () => {
  it('owner sees the strip with an Edit link to Settings > Registration, and Payments', () => {
    renderTeams('owner');
    const edit = screen.getByRole('link', { name: 'Edit' });
    expect(edit.getAttribute('href')).toBe('/tournament/t1/setup?section=registration');
    expect(screen.getByText('Payments')).toBeTruthy();
  });

  it('editor sees the strip WITHOUT an Edit link and no Payments section', () => {
    renderTeams('editor');
    expect(screen.getByText('Registration')).toBeTruthy();
    expect(screen.getByText(/^Open · closes /)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.queryByText('Payments')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
  });

  it('scorekeeper sees no Payments section, no Inbox tab and no team controls', () => {
    renderTeams('scorekeeper');
    expect(screen.queryByText('Payments')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Inbox/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Auto Seed/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    expect(screen.queryByText(/SEK|Unpaid/)).toBeNull();
  });

  it('?filter=unpaid presets "Unpaid only" for payment roles', () => {
    renderTeams('owner', '?view=teams&filter=unpaid');
    expect(pressed(/Unpaid only/)).toBe('true');
    expect(screen.getByText('Bravo')).toBeTruthy();
    expect(screen.queryByText('Alpha')).toBeNull();
  });

  it('?filter=unpaid does nothing visible for an editor', () => {
    renderTeams('editor', '?filter=unpaid');
    expect(screen.queryByRole('button', { name: /Unpaid only/ })).toBeNull();
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.getByText('Bravo')).toBeTruthy();
  });
});
