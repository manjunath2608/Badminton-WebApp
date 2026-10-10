import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

describe('PublicRegistrationPage arrival from the spectator page', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    localStorage.clear();
  });

  function renderWithState(state: unknown) {
    const root = makeTournament({
      id: 'evt', tournyStyleEnabled: true, childTournamentIds: ['c1', 'c2'],
      tournyStyleCategories: [{ id: 'k1', name: "Men's Doubles", isActive: true }, { id: 'k2', name: 'Mixed Doubles', isActive: true }],
    });
    const child = (id: string, categoryId: string, label: string) => makeTournament({ id, name: label, parentTournamentId: 'evt', categoryId, categoryLabel: label });
    useTournamentStore.setState({ tournaments: { evt: root, c1: child('c1', 'k1', "Men's Doubles"), c2: child('c2', 'k2', 'Mixed Doubles') }, activeTournamentId: null });
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof Element.prototype.scrollIntoView;
    return render(
      <MemoryRouter initialEntries={[{ pathname: '/tournament/evt/join', state }]}>
        <Routes>
          <Route path="/tournament/:id/join" element={<PublicRegistrationPage />} />
        </Routes>
      </MemoryRouter>
    );
  }

  it('preselects the category passed in router state', () => {
    renderWithState({ registerCategoryId: 'c2' });
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    const checked = radios.filter((radio) => radio.checked).map((radio) => radio.closest('label')?.textContent || '');
    expect(checked.some((text) => text.includes('Mixed Doubles'))).toBe(true);
    expect(checked.some((text) => text.includes("Men's Doubles"))).toBe(false);
  });

  it('leaves the category unselected without router state', () => {
    renderWithState(undefined);
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    const checked = radios.filter((radio) => radio.checked).map((radio) => radio.closest('label')?.textContent || '');
    expect(checked.some((text) => text.includes('Doubles'))).toBe(false);
  });
});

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

  interface Fill {
    p1Name?: string; p1Phone?: string; p1Email?: string;
    p2Name?: string; p2Phone?: string; p2Email?: string;
    paid?: 'Yes' | 'No' | null;
  }

  function fillRegistration(o: Fill = {}) {
    const set = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    set('Player 1 name', o.p1Name ?? 'Alice');
    set('Player 1 WhatsApp number', o.p1Phone ?? '070 123 45 67');
    set('Player 1 email', o.p1Email ?? 'Alice@Example.com');
    set('Player 2 name', o.p2Name ?? 'Bob');
    set('Player 2 WhatsApp number', o.p2Phone ?? '072 987 65 43');
    set('Player 2 email', o.p2Email ?? 'bob@example.com');
    if (o.paid !== null) fireEvent.click(screen.getByLabelText(o.paid ?? 'No'));
  }

  const submit = () => fireEvent.click(screen.getByRole('button', { name: /Submit Registration/i }));

  it('asks for name, WhatsApp number and email for BOTH players, plus the payment answer', () => {
    renderPublicRegistrationPage();

    [1, 2].forEach((n) => {
      ['name', 'WhatsApp number', 'email'].forEach((field) => {
        const input = screen.getByLabelText(`Player ${n} ${field}`);
        expect(input).toBeTruthy();
        expect(input.getAttribute('aria-required')).toBe('true');
      });
    });
    expect(screen.getByText(/We'll send tournament updates on WhatsApp and email/i)).toBeTruthy();
    expect(screen.getByText(/Have you paid the registration fee/i)).toBeTruthy();
    expect((screen.getByLabelText('Yes') as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('No') as HTMLInputElement).checked).toBe(false);
    ['Team name', 'Captain name', 'Skill level', 'Note'].forEach((label) => {
      expect(screen.queryByLabelText(label)).toBeNull();
    });
  });

  it('formats the WhatsApp number while typing and shows what will be saved', () => {
    renderPublicRegistrationPage();
    const phone = screen.getByLabelText('Player 1 WhatsApp number') as HTMLInputElement;
    fireEvent.change(phone, { target: { value: '0701234567' } });
    expect(phone.value).toBe('070 123 45 67');
    expect(screen.getByText('We will save this as +46 70 123 45 67')).toBeTruthy();
    fireEvent.change(phone, { target: { value: '+46701234567' } });
    expect(phone.value).toBe('+46 70 123 45 67');
  });

  it('submits a team registration request with both partners\' contacts, without adding a pair', async () => {
    renderPublicRegistrationPage();

    fillRegistration({ paid: 'Yes' });
    submit();

    const confirmation = await screen.findByTestId('registration-confirmation');
    expect(confirmation.textContent).toMatch(/Registration received/);
    expect(confirmation.textContent).toMatch(/REQUEST-/);
    expect(confirmation.textContent).toMatch(/Spring Cup/);
    expect(confirmation.textContent).toMatch(/Alice \/ Bob/);
    expect(confirmation.textContent).toMatch(/\+46 70 123 45 67/);
    expect(confirmation.textContent).toMatch(/\+46 72 987 65 43/);
    expect(confirmation.textContent).toMatch(/bob@example\.com/);
    expect(confirmation.textContent).toMatch(/you reported that you have paid/i);
    expect(confirmation.textContent).toMatch(/What happens next/);

    expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      type: 'team_registration',
      status: 'pending',
      teamName: 'Alice / Bob',
      player1: { name: 'Alice', phone: '+46701234567', email: 'alice@example.com' },
      player2: { name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
      requester: { name: 'Alice', email: 'alice@example.com', phone: '+46701234567' },
      paymentStatus: 'paid',
    }));
    expect(usePairStore.getState().pairs).toEqual({});

    // The form comes back empty for another team.
    fireEvent.click(screen.getByRole('button', { name: /Register another team/i }));
    expect((screen.getByLabelText('Player 1 name') as HTMLInputElement).value).toBe('');
  });

  it('shows inline, accessible errors for a landline, a bad email and a missing payment answer', async () => {
    renderPublicRegistrationPage();

    fillRegistration({ p1Phone: '08 123 456 78', p2Email: 'nope', paid: null });
    submit();

    expect(await screen.findByText(/looks like a landline/i)).toBeTruthy();
    expect(screen.getByText(/Enter a valid email address/i)).toBeTruthy();
    expect(screen.getByText('Please answer this question')).toBeTruthy();
    const phone = screen.getByLabelText('Player 1 WhatsApp number');
    expect(phone.getAttribute('aria-invalid')).toBe('true');
    const describedBy = phone.getAttribute('aria-describedby') || '';
    expect(describedBy.split(' ').some((id) => document.getElementById(id)?.textContent?.includes('landline'))).toBe(true);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('requires every mandatory contact field of both players', async () => {
    renderPublicRegistrationPage();

    submit();

    expect(await screen.findAllByText('WhatsApp number is required')).toHaveLength(2);
    expect(screen.getAllByText('Email is required')).toHaveLength(2);
    expect(screen.getByText('Player 1 name is required')).toBeTruthy();
    expect(screen.getByText('Player 2 name is required')).toBeTruthy();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('blocks identical partners: same name, same number and same email each get a friendly error', async () => {
    renderPublicRegistrationPage();

    fillRegistration({ p2Name: ' alice ', p2Phone: '+46701234567', p2Email: 'ALICE@example.com', paid: 'No' });
    submit();

    expect(await screen.findByText('Player 2 must be a different player')).toBeTruthy();
    expect(screen.getByText('Use a different WhatsApp number than Player 1')).toBeTruthy();
    expect(screen.getByText('Use a different email address than Player 1')).toBeTruthy();
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('shows the store\'s duplicate-contact message when a contact is already registered in this category', async () => {
    useRegistrationRequestStore.setState({
      requests: {
        old: {
          id: 'old', tournamentId: 'tournament-1', type: 'team_registration', status: 'pending', teamName: 'Cy / Di',
          player1: { name: 'Cy', phone: '+46701234567', email: 'cy@example.com' },
          player2: { name: 'Di', phone: '+46730000000', email: 'di@example.com' },
          requester: { name: 'Cy', phone: '+46701234567', email: 'cy@example.com' },
          createdAt: '', updatedAt: '',
        },
      },
    });
    renderPublicRegistrationPage();
    fillRegistration({ p1Name: 'Eve', p1Phone: '073 111 22 33', p1Email: 'eve@example.com', p2Phone: '070 123 45 67', paid: 'No' });
    submit();
    expect(await screen.findByText('This WhatsApp number is already registered in this category.')).toBeTruthy();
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
      expect(screen.getAllByText(/Check-in request/i).length).toBeGreaterThan(0);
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

    it('shows open categories as radio cards, requires a deliberate choice, and files the request under it', async () => {
      renderMultiCategory({
        registrationDeadlineAt: '2099-01-01T10:00:00.000Z',
        registrationInfo: { entryFeePerTeam: 300, categoryFees: { 'child-xd': 500 } },
      });
      expect(screen.queryByLabelText('Category')).toBeNull();
      const group = screen.getByRole('radiogroup');
      const radios = within(group).getAllByRole('radio') as HTMLInputElement[];
      expect(radios.map((r) => r.closest('label')?.textContent)).toEqual([
        expect.stringContaining("Men's Doubles Intermediate"),
        expect.stringContaining('Mixed Doubles Beginner'),
      ]);
      expect(radios.every((r) => r.type === 'radio' && !r.checked)).toBe(true);
      expect(within(group).getByText(/300 SEK/)).toBeTruthy();
      expect(within(group).getAllByText(/0 teams registered/)).toHaveLength(2);
      // Payment fee line shows the default until a card is chosen.
      expect(screen.getByTestId('payment-fee').textContent).toContain('300 SEK');

      // No category chosen: blocked with an inline error.
      fillRegistration();
      submit();
      expect(await within(group).findByText('Please choose a category')).toBeTruthy();
      expect(mocks.set).not.toHaveBeenCalled();

      fireEvent.click(radios[1]);
      expect(radios[1].checked).toBe(true);
      expect(radios[0].checked).toBe(false);
      expect(screen.queryByText('Please choose a category')).toBeNull();
      expect(screen.getByTestId('payment-fee').textContent).toContain('500 SEK');
      fireEvent.click(radios[0]);
      expect(screen.getByTestId('payment-fee').textContent).toContain('300 SEK');
      fireEvent.click(radios[1]);
      submit();

      const confirmation = await screen.findByTestId('registration-confirmation');
      expect(confirmation.textContent).toMatch(/Mixed Doubles Beginner/);
      expect(mocks.set).toHaveBeenCalledWith(
        { path: 'registrationRequests/child-xd/request-1' },
        expect.objectContaining({ tournamentId: 'child-xd', type: 'team_registration' })
      );
    });

    it('uses native radios in one named group so arrow keys move the choice', () => {
      renderMultiCategory({ registrationDeadlineAt: '2099-01-01T10:00:00.000Z' });
      const radios = within(screen.getByRole('radiogroup')).getAllByRole('radio') as HTMLInputElement[];
      expect(new Set(radios.map((r) => r.name)).size).toBe(1);
      expect(radios[0].name).not.toBe('');
    });

    it('leaves out categories that are closed (past registration)', () => {
      renderMultiCategory({ registrationDeadlineAt: '2099-01-01T10:00:00.000Z' });
      act(() => {
        useTournamentStore.setState((state) => ({
          tournaments: { ...state.tournaments, 'child-md': { ...state.tournaments['child-md'], status: 'group_stage' } },
        }));
      });
      // Only one category is still open: it is the only card and is pre-selected.
      const radios = within(screen.getByRole('radiogroup')).getAllByRole('radio') as HTMLInputElement[];
      expect(radios).toHaveLength(1);
      expect(radios[0].checked).toBe(true);
      expect(radios[0].closest('label')?.textContent).toContain('Mixed Doubles Beginner');
      expect(screen.queryByText("Men's Doubles Intermediate")).toBeNull();
    });

    it('pre-selects the category when the public link is for a single category', async () => {
      const root = makeTournament({ id: 'root-1', tournyStyleEnabled: true, childTournamentIds: ['child-xd'] });
      useTournamentStore.setState({
        tournaments: {
          'root-1': root,
          'child-xd': makeTournament({ id: 'child-xd', parentTournamentId: 'root-1', categoryId: 'c-xd', categoryLabel: 'Mixed Doubles Beginner', status: 'setup' }),
        },
        activeTournamentId: null,
      });
      render(
        <MemoryRouter initialEntries={['/tournament/child-xd/join']}>
          <Routes>
            <Route path="/tournament/:id/join" element={<PublicRegistrationPage />} />
          </Routes>
        </MemoryRouter>
      );
      const only = within(screen.getByRole('radiogroup')).getAllByRole('radio') as HTMLInputElement[];
      expect(only).toHaveLength(1);
      expect(only[0].checked).toBe(true);
      fillRegistration();
      submit();
      await screen.findByTestId('registration-confirmation');
      expect(mocks.set).toHaveBeenCalledWith(
        { path: 'registrationRequests/child-xd/request-1' },
        expect.objectContaining({ tournamentId: 'child-xd' })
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

