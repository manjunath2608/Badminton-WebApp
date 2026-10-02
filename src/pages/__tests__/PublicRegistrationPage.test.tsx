import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicRegistrationPage } from '../PublicRegistrationPage';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Pair, Tournament } from '../../types';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn(),
  off: vi.fn(),
  uuid: vi.fn(),
}));

vi.mock('../../lib/firebase', () => ({
  getFirebaseDatabase: vi.fn(() => mocks.db),
}));

vi.mock('firebase/database', () => ({
  ref: mocks.ref,
  set: mocks.set,
  update: mocks.update,
  onValue: mocks.onValue,
  off: mocks.off,
}));

vi.mock('uuid', () => ({
  v4: mocks.uuid,
}));

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 'tournament-1',
    name: 'Spring Cup',
    date: '2026-05-02',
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
    },
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-01T10:00:00.000Z',
    ...overrides,
  };
}

function makePair(overrides: Partial<Pair> = {}): Pair {
  return {
    id: 'pair-1',
    teamName: 'Net Ninjas',
    player1: { id: 'public-player-1', name: '' },
    player2: { id: 'public-player-2', name: '' },
    tournamentId: 'tournament-1',
    isActive: true,
    checkedIn: false,
    createdAt: '2026-05-01T10:00:00.000Z',
    ...overrides,
  };
}

function renderPublicRegistrationPage(tournament = makeTournament()) {
  useTournamentStore.setState({
    tournaments: { [tournament.id]: tournament },
    activeTournamentId: null,
  });

  return render(
    <MemoryRouter initialEntries={[`/tournament/${tournament.id}/join`]}>
      <Routes>
        <Route path="/tournament/:id/join" element={<PublicRegistrationPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('PublicRegistrationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.uuid.mockReturnValue('request-1');
    mocks.set.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useRegistrationRequestStore.setState({ requests: {} });
    localStorage.clear();
  });

  function fillRegistration(overrides: { whatsapp?: string; email?: string; paid?: 'Yes' | 'No' | null } = {}) {
    fireEvent.change(screen.getByLabelText('Player 1'), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByLabelText('Player 2'), { target: { value: 'Bob' } });
    fireEvent.change(screen.getByLabelText(/WhatsApp number/i), { target: { value: overrides.whatsapp ?? '070 123 45 67' } });
    fireEvent.change(screen.getByLabelText(/^Email/i), { target: { value: overrides.email ?? 'Alice@Example.com' } });
    if (overrides.paid !== null) fireEvent.click(screen.getByLabelText(overrides.paid ?? 'No'));
  }

  it('only shows the simplified registration fields', () => {
    renderPublicRegistrationPage();

    ['Player 1', 'Player 2', /WhatsApp number/i, /^Email/i].forEach((label) => {
      expect(screen.getByLabelText(label)).toBeTruthy();
    });
    expect(screen.getByText(/Have you paid the registration fee/i)).toBeTruthy();
    expect((screen.getByLabelText('Yes') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('No') as HTMLInputElement).checked).toBe(false);
    ['Team name', 'Captain name', 'Captain email', 'Captain phone', 'Player 1 phone', 'Player 2 email', 'Skill level', 'Note'].forEach((label) => {
      expect(screen.queryByLabelText(label)).toBeNull();
    });
  });

  it('submits a team registration request without adding a pair', async () => {
    renderPublicRegistrationPage();

    fillRegistration({ paid: 'Yes' });
    fireEvent.click(screen.getByRole('button', { name: /Submit Registration/i }));

    await waitFor(() => {
      expect(screen.getByText(/Registration received\. You will appear in the tournament once confirmed/i)).toBeTruthy();
    });
    expect(screen.getAllByText(/Reference REQUEST-/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/you reported that you have paid/i)).toBeTruthy();

    expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      type: 'team_registration',
      status: 'pending',
      teamName: 'Alice / Bob',
      requester: { name: 'Alice', email: 'alice@example.com', phone: '+46701234567' },
      paymentStatus: 'paid',
    }));
    expect(usePairStore.getState().pairs).toEqual({});
  });

  it('shows inline errors for a landline, a bad email and a missing payment answer', async () => {
    renderPublicRegistrationPage();

    fillRegistration({ whatsapp: '08 123 456 78', email: 'nope', paid: null });
    fireEvent.click(screen.getByRole('button', { name: /Submit Registration/i }));

    expect(await screen.findByText(/looks like a landline/i)).toBeTruthy();
    expect(screen.getByText(/Enter a valid email address/i)).toBeTruthy();
    expect(screen.getByText('Please answer this question')).toBeTruthy();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('requires both mandatory contact fields', async () => {
    renderPublicRegistrationPage();

    fillRegistration({ whatsapp: '', email: '', paid: 'No' });
    fireEvent.click(screen.getByRole('button', { name: /Submit Registration/i }));

    expect(await screen.findByText('WhatsApp number is required')).toBeTruthy();
    expect(screen.getByText('Email is required')).toBeTruthy();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('submits a check-in request without checking in the public pair', async () => {
    usePairStore.setState({ pairs: { 'pair-1': makePair() } });
    renderPublicRegistrationPage();

    fireEvent.click(screen.getByRole('button', { name: /^Check in$/i }));
    fireEvent.change(screen.getByLabelText('Team'), { target: { value: 'pair-1' } });
    fireEvent.change(screen.getByLabelText(/Captain name/i), { target: { value: 'Alice' } });
    fireEvent.change(screen.getByLabelText(/Captain phone/i), { target: { value: '+46700000001' } });

    fireEvent.click(screen.getByRole('button', { name: /Submit Check-In/i }));

    await waitFor(() => {
      expect(screen.getByText(/Check-in request submitted/i)).toBeTruthy();
    });

    expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      type: 'check_in',
      pairId: 'pair-1',
      teamName: 'Net Ninjas',
      status: 'pending',
    }));
    expect(usePairStore.getState().pairs['pair-1'].checkedIn).toBe(false);
  });

  it('blocks self-service check-in when the team is already checked in', () => {
    usePairStore.setState({ pairs: { 'pair-1': makePair({ checkedIn: true }) } });
    renderPublicRegistrationPage();

    fireEvent.click(screen.getByRole('button', { name: /^Check in$/i }));
    fireEvent.change(screen.getByLabelText('Team'), { target: { value: 'pair-1' } });

    expect(screen.getByText(/Already checked in/i)).toBeTruthy();
    expect((screen.getByRole('button', { name: /Submit Check-In/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  describe('registration window and categories', () => {
    function renderMultiCategory(rootOverrides: Partial<Tournament> = {}) {
      const root = makeTournament({
        id: 'root-1',
        tournyStyleEnabled: true,
        tournyStyleCategories: [
          { id: 'c-md', name: "Men's Doubles Intermediate", isActive: true },
          { id: 'c-xd', name: 'Mixed Doubles Beginner', isActive: true },
          { id: 'c-off', name: 'Retired Category', isActive: false },
        ],
        childTournamentIds: ['child-md', 'child-xd', 'child-off'],
        ...rootOverrides,
      });
      const child = (id: string, categoryId: string, label: string) => makeTournament({
        id, parentTournamentId: 'root-1', categoryId, categoryLabel: label, status: 'setup',
      });
      useTournamentStore.setState({
        tournaments: {
          'root-1': root,
          'child-md': child('child-md', 'c-md', "Men's Doubles Intermediate"),
          'child-xd': child('child-xd', 'c-xd', 'Mixed Doubles Beginner'),
          'child-off': child('child-off', 'c-off', 'Retired Category'),
        },
        activeTournamentId: null,
      });
      return render(
        <MemoryRouter initialEntries={['/tournament/root-1/join']}>
          <Routes>
            <Route path="/tournament/:id/join" element={<PublicRegistrationPage />} />
          </Routes>
        </MemoryRouter>
      );
    }

    function fillAndSubmit() {
      fillRegistration();
      fireEvent.click(screen.getByRole('button', { name: /Submit Registration/i }));
    }

    it('files the request under the category the registrant chose', async () => {
      renderMultiCategory({ registrationDeadlineAt: '2099-01-01T10:00:00.000Z' });
      const select = screen.getByLabelText('Category') as HTMLSelectElement;
      const labels = Array.from(select.options).map((option) => option.text);
      expect(labels).toEqual(["Men's Doubles Intermediate", 'Mixed Doubles Beginner']);

      fireEvent.change(select, { target: { value: 'child-xd' } });
      fillAndSubmit();

      await waitFor(() => expect(screen.getByText(/Registration received\./i)).toBeTruthy());
      expect(mocks.set).toHaveBeenCalledWith(
        { path: 'registrationRequests/child-xd/request-1' },
        expect.objectContaining({ tournamentId: 'child-xd', type: 'team_registration' })
      );
    });

    it('hides the form and rejects submission once the deadline has passed', () => {
      renderMultiCategory({ registrationDeadlineAt: '2020-01-01T10:00:00.000Z' });
      expect(screen.getByText('Team registration is not available')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Submit Registration/i })).toBeNull();
      expect(screen.getAllByText(/Registration closed/i).length).toBeGreaterThan(0);
      expect(mocks.set).not.toHaveBeenCalled();
    });
  });
});

