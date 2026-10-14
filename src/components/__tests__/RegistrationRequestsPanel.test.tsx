import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { RegistrationRequestsPanel } from '../RegistrationRequestsPanel';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useToastStore } from '../../stores/toastStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { RegistrationRequest } from '../../types';
import type { TeamRegistrationRequest } from '../../types/registrationRequest';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn(() => () => {}),
}));

vi.mock('../../lib/firebase', () => ({
  getFirebaseDatabase: vi.fn(() => mocks.db),
}));

vi.mock('firebase/database', () => ({
  ref: mocks.ref,
  set: mocks.set,
  update: mocks.update,
  onValue: mocks.onValue,
}));

function authValue(role: 'admin' | 'editor' = 'admin'): AuthContextValue {
  return {
    user: { uid: `${role}-user`, email: `${role}@example.com`, displayName: role } as AuthContextValue['user'],
    appUser: {
      uid: `${role}-user`,
      email: `${role}@example.com`,
      displayName: role,
      photoURL: null,
      phoneNumber: null,
      role,
      isOwner: false,
      createdAt: '2026-05-01T10:00:00.000Z',
      lastLoginAt: '2026-05-01T10:00:00.000Z',
    },
    loading: false,
    signInWithGoogle: async () => {},
    signInWithEmail: async () => {},
    signUpWithEmail: async () => {},
    signOut: async () => {},
    isConfigured: true,
    error: null,
    clearError: () => {},
  };
}

function pendingTeamRequest(): RegistrationRequest {
  return {
    id: 'request-1',
    tournamentId: 'tournament-1',
    type: 'team_registration',
    status: 'pending',
    teamName: 'Public Team',
    player1: { name: 'Alice', email: 'alice@example.com' },
    player2: { name: 'Bob', phone: '+46700000001' },
    requester: { name: 'Alice', email: 'alice@example.com' },
    skillLevel: 'intermediate',
    createdAt: '2026-05-01T10:00:00.000Z',
    updatedAt: '2026-05-01T10:00:00.000Z',
  };
}

function renderPanel(role: 'admin' | 'editor' = 'admin') {
  return render(
    <AuthContext.Provider value={authValue(role)}>
      <RegistrationRequestsPanel
        tournamentId="tournament-1"
        pairs={Object.values(usePairStore.getState().pairs)}
        canManageTeams
      />
    </AuthContext.Provider>
  );
}

describe('RegistrationRequestsPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue(undefined);
    usePairStore.setState({ pairs: {} });
    useRegistrationRequestStore.setState({ requests: { 'request-1': pendingTeamRequest() } });
    useToastStore.setState({ toasts: [] });
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it('lets an editor approve a team request into the pair store and resolve the request', async () => {
    renderPanel('editor');

    fireEvent.click(screen.getByRole('button', { name: /Approve/i }));

    await waitFor(() => {
      expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1);
    });

    const pair = Object.values(usePairStore.getState().pairs)[0];
    expect(pair).toMatchObject({
      tournamentId: 'tournament-1',
      teamName: 'Public Team',
      skillLevel: 'intermediate',
      player1: { name: 'Alice', email: 'alice@example.com' },
      player2: { name: 'Bob', phone: '+46700000001' },
    });
    expect(mocks.update).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      status: 'approved',
      resolvedBy: 'editor-user',
    }));
    expect(useRegistrationRequestStore.getState().requests['request-1'].status).toBe('approved');
  });

  it('shows the reported payment status, contact and the pair keeps it when approved', async () => {
    useRegistrationRequestStore.setState({
      requests: {
        'request-1': {
          ...(pendingTeamRequest() as TeamRegistrationRequest),
          requester: { name: 'Alice', email: 'alice@example.com', phone: '+46701234567' },
          // Legacy request: only the registrant's contact (player 1) was collected.
          player1: { name: 'Alice' },
          paymentStatus: 'paid',
        },
      },
    });
    renderPanel();

    expect(screen.getByTestId('payment-control').getAttribute('data-payment-state')).toBe('reported_paid');
    expect(screen.getByText('+46 70 123 45 67')).toBeTruthy();
    expect(screen.getByText('alice@example.com')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Approve/i }));
    await waitFor(() => expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1));
    const pair = Object.values(usePairStore.getState().pairs)[0];
    expect(pair).toMatchObject({ id: 'request-1', paymentStatus: 'paid' });
    expect(pair.paymentConfirmed).toBeUndefined();
  });

  it('lets organizers mark a pending team request paid, and the confirmation survives approval', async () => {
    renderPanel();
    expect(screen.getByTestId('payment-control').getAttribute('data-payment-state')).toBe('unpaid');
    fireEvent.click(screen.getByRole('radio', { name: 'Mark Public Team as paid' }));
    expect(useRegistrationRequestStore.getState().requests['request-1']).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
      { path: 'registrationRequests/tournament-1/request-1' },
      expect.objectContaining({ paymentStatus: 'paid', paymentConfirmed: true }),
    ));

    fireEvent.click(screen.getByRole('button', { name: /Approve/i }));
    await waitFor(() => expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1));
    expect(Object.values(usePairStore.getState().pairs)[0]).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
  });

  it('"Unpaid only" filters the requests list to teams that have not paid or reported', () => {
    useRegistrationRequestStore.setState({
      requests: {
        'request-1': { ...(pendingTeamRequest() as TeamRegistrationRequest), paymentStatus: 'unpaid' },
        'request-2': { ...(pendingTeamRequest() as TeamRegistrationRequest), id: 'request-2', teamName: 'Paid Team', paymentStatus: 'paid', paymentConfirmed: true },
      },
    });
    renderPanel();
    expect(screen.getByText('Paid Team')).toBeTruthy();
    expect(screen.getByTestId('unpaid-only-count').textContent).toBe('1');
    fireEvent.click(screen.getByRole('button', { name: /Unpaid only/ }));
    expect(screen.queryByText('Paid Team')).toBeNull();
    expect(screen.getByText('Public Team')).toBeTruthy();
  });

  it('shows editors the requests but no payment at all: no controls, no Unpaid-only filter, no reported text', () => {
    useRegistrationRequestStore.setState({
      requests: {
        'request-1': { ...(pendingTeamRequest() as TeamRegistrationRequest), paymentStatus: 'unpaid' },
        'request-2': { ...(pendingTeamRequest() as TeamRegistrationRequest), id: 'request-2', teamName: 'Paid Team', paymentStatus: 'paid' },
      },
    });
    renderPanel('editor');
    expect(screen.getByText('Public Team')).toBeTruthy();
    expect(screen.getByText('Paid Team')).toBeTruthy();
    expect(screen.queryByTestId('payment-control')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('button', { name: /Unpaid only/ })).toBeNull();
    expect(screen.queryByTestId('unpaid-only-count')).toBeNull();
    expect(screen.queryByText(/unpaid|reported paid|payment/i)).toBeNull();
    // Moderation still works for editors.
    expect(screen.getAllByRole('button', { name: /Approve/i }).length).toBeGreaterThan(0);
  });

  it('puts a payment control on waiting solo players in the requests list too', async () => {
    useRegistrationRequestStore.setState({
      requests: {
        'solo-1': {
          id: 'solo-1', tournamentId: 'tournament-1', type: 'solo_registration', status: 'pending', teamName: 'Eve',
          player1: { name: 'Eve', email: 'eve@example.com' }, requester: { name: 'Eve', email: 'eve@example.com' },
          paymentStatus: 'unpaid', publicConsent: false, createdAt: '2026-05-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z',
        } as RegistrationRequest,
      },
    });
    renderPanel();
    const row = screen.getByTestId('pending-partner-request');
    fireEvent.click(within(row).getByRole('radio', { name: 'Mark Eve as paid' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
      { path: 'registrationRequests/tournament-1/solo-1' },
      expect.objectContaining({ paymentStatus: 'paid', paymentConfirmed: true }),
    ));
  });

  it('shows both players\' WhatsApp and email with one-click links and copy buttons', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    useRegistrationRequestStore.setState({
      requests: {
        'request-1': {
          ...(pendingTeamRequest() as TeamRegistrationRequest),
          player1: { name: 'Alice', phone: '+46701234567', email: 'alice@example.com' },
          player2: { name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
        },
      },
    });
    renderPanel();

    expect(screen.getByRole('link', { name: 'WhatsApp Alice' }).getAttribute('href')).toBe('https://wa.me/46701234567');
    expect(screen.getByRole('link', { name: 'WhatsApp Bob' }).getAttribute('href')).toBe('https://wa.me/46729876543');
    expect(screen.getByRole('link', { name: 'Email Alice' }).getAttribute('href')).toBe('mailto:alice@example.com');
    expect(screen.getByRole('link', { name: 'Email Bob' }).getAttribute('href')).toBe('mailto:bob@example.com');
    expect(screen.getByRole('link', { name: 'WhatsApp Bob' }).getAttribute('rel')).toContain('noopener');

    fireEvent.click(screen.getByRole('button', { name: "Copy Bob's WhatsApp number" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('+46729876543'));
    fireEvent.click(screen.getByRole('button', { name: "Copy Alice's email" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('alice@example.com'));
  });

  it('explains why a pending request was not added automatically', () => {
    useRegistrationRequestStore.setState({
      requests: { 'request-1': { ...(pendingTeamRequest() as TeamRegistrationRequest), paymentStatus: 'unpaid' } },
    });
    usePairStore.setState({
      pairs: {
        p: {
          id: 'p', teamName: 'Public Team', tournamentId: 'tournament-1', isActive: true, createdAt: '',
          player1: { id: 'a', name: 'Someone' }, player2: { id: 'b', name: 'Else' },
        },
      },
    });
    useTournamentStore.setState({
      tournaments: {
        'tournament-1': {
          id: 'tournament-1', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
          settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
          createdAt: '', updatedAt: '',
        },
      },
    });
    renderPanel();

    expect(screen.getByText('Unpaid')).toBeTruthy();
    expect(screen.getByText(/Not added automatically: A team called "Public Team" is already registered/)).toBeTruthy();
    useTournamentStore.setState({ tournaments: {} });
  });

  describe('multi-category events', () => {
    const categories = [
      { id: 'cat-md', label: "Men's Doubles Intermediate" },
      { id: 'cat-xd', label: 'Mixed Doubles Beginner' },
    ];

    function categoryRequest(id: string, tournamentId: string, teamName: string): RegistrationRequest {
      return { ...(pendingTeamRequest() as TeamRegistrationRequest), id, tournamentId, teamName, player1: { name: `${teamName} A` }, player2: { name: `${teamName} B` } };
    }

    function renderCategoryPanel(activeId = 'cat-md') {
      return render(
        <AuthContext.Provider value={authValue()}>
          <RegistrationRequestsPanel
            tournamentId={activeId}
            pairs={Object.values(usePairStore.getState().pairs).filter((pair) => pair.tournamentId === activeId)}
            categories={categories}
            canManageTeams
          />
        </AuthContext.Provider>
      );
    }

    beforeEach(() => {
      useRegistrationRequestStore.setState({
        requests: {
          r1: categoryRequest('r1', 'cat-md', 'Smash Bros'),
          r2: categoryRequest('r2', 'cat-xd', 'Mixed Nuts'),
          r3: categoryRequest('r3', 'cat-xd', 'Net Gains'),
          gone: categoryRequest('gone', 'cat-deleted', 'Ghosts'),
        },
      });
    });

    it('shows per-category counts and filters pending requests by category', () => {
      renderCategoryPanel();
      expect(screen.getByRole('button', { name: /All categories/ }).textContent).toMatch(/3$/);
      expect(screen.getByRole('button', { name: /Men's Doubles Intermediate/ }).textContent).toMatch(/1$/);
      expect(screen.getByRole('button', { name: /Mixed Doubles Beginner/ }).textContent).toMatch(/2$/);
      expect(screen.getByText('Smash Bros')).toBeTruthy();
      expect(screen.queryByText('Mixed Nuts')).toBeNull();
      expect(screen.queryByText('Ghosts')).toBeNull();

      fireEvent.click(screen.getByRole('button', { name: /Mixed Doubles Beginner/ }));
      expect(screen.getByText('Mixed Nuts')).toBeTruthy();
      expect(screen.getByText('Net Gains')).toBeTruthy();
      expect(screen.queryByText('Smash Bros')).toBeNull();
    });

    it('approves a request into the category it was submitted for, not the active tab', async () => {
      renderCategoryPanel('cat-md');
      fireEvent.click(screen.getByRole('button', { name: /All categories/ }));
      const card = screen.getByText('Mixed Nuts').closest('div.rounded-lg') as HTMLElement;
      fireEvent.click(within(card).getByRole('button', { name: /Approve/i }));

      await waitFor(() => expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1));
      expect(Object.values(usePairStore.getState().pairs)[0]).toMatchObject({ tournamentId: 'cat-xd', teamName: 'Mixed Nuts' });
      expect(mocks.update).toHaveBeenCalledWith({ path: 'registrationRequests/cat-xd/r2' }, expect.objectContaining({ status: 'approved' }));
    });

    it('lets the admin approve into a different category than the registrant picked and keeps the original choice', async () => {
      renderCategoryPanel('cat-md');
      const card = screen.getByText('Smash Bros').closest('div.rounded-lg') as HTMLElement;
      const select = within(card).getByLabelText('Category for Smash Bros') as HTMLSelectElement;
      expect(Array.from(select.options).map((option) => option.text)).toEqual([
        "Men's Doubles Intermediate (requested)",
        'Mixed Doubles Beginner',
      ]);
      fireEvent.change(select, { target: { value: 'cat-xd' } });
      expect(within(card).getByText(/Registrant asked for Men's Doubles Intermediate/)).toBeTruthy();
      fireEvent.click(within(card).getByRole('button', { name: /Approve/i }));

      await waitFor(() => expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1));
      expect(Object.values(usePairStore.getState().pairs)[0]).toMatchObject({
        tournamentId: 'cat-xd',
        requestedCategoryId: 'cat-md',
        teamName: 'Smash Bros',
      });
      // The request itself is still resolved at the category it was filed under.
      expect(mocks.update).toHaveBeenCalledWith({ path: 'registrationRequests/cat-md/r1' }, expect.objectContaining({ status: 'approved' }));
    });

    it('re-checks duplicates against the chosen category and disables Approve with a reason', () => {
      usePairStore.getState().addPair({
        tournamentId: 'cat-xd', teamName: 'Other Team',
        player1: { name: 'Smash Bros A' }, player2: { name: 'Somebody' },
      });
      renderCategoryPanel('cat-md');
      const card = screen.getByText('Smash Bros').closest('div.rounded-lg') as HTMLElement;
      fireEvent.change(within(card).getByLabelText('Category for Smash Bros'), { target: { value: 'cat-xd' } });

      expect(within(card).getByText(/Cannot add to Mixed Doubles Beginner: One of these players is already registered/)).toBeTruthy();
      expect((within(card).getByRole('button', { name: /Approve/i }) as HTMLButtonElement).disabled).toBe(true);

      fireEvent.change(within(card).getByLabelText('Category for Smash Bros'), { target: { value: 'cat-md' } });
      expect((within(card).getByRole('button', { name: /Approve/i }) as HTMLButtonElement).disabled).toBe(false);
    });

    it('only offers categories that are still open for registration', () => {
      useTournamentStore.setState({
        tournaments: {
          'cat-md': { id: 'cat-md', status: 'registration' } as never,
          'cat-xd': { id: 'cat-xd', status: 'group_stage' } as never,
        },
      });
      renderCategoryPanel('cat-md');
      // Only one open category left: no dropdown is needed.
      expect(screen.queryByLabelText('Category for Smash Bros')).toBeNull();
      useTournamentStore.setState({ tournaments: {} });
    });

    it('allows the same team name in a different category', async () => {
      usePairStore.getState().addPair({
        tournamentId: 'cat-md', teamName: 'Mixed Nuts',
        player1: { name: 'Other One' }, player2: { name: 'Other Two' },
      });
      renderCategoryPanel('cat-xd');
      const card = screen.getByText('Mixed Nuts').closest('div.rounded-lg') as HTMLElement;
      fireEvent.click(within(card).getByRole('button', { name: /Approve/i }));
      await waitFor(() => expect(mocks.update).toHaveBeenCalled());
      expect(Object.values(usePairStore.getState().pairs).filter((pair) => pair.tournamentId === 'cat-xd')).toHaveLength(1);
    });

    it('retries safely: a failed resolve leaves the team once, and a second approve completes the request', async () => {
      mocks.update.mockRejectedValueOnce(new Error('offline'));
      renderCategoryPanel('cat-md');
      fireEvent.click(screen.getByRole('button', { name: /Approve/i }));
      await waitFor(() => expect(mocks.update).toHaveBeenCalledTimes(1));
      await waitFor(() => expect((screen.getByRole('button', { name: /Approve/i }) as HTMLButtonElement).disabled).toBe(false));
      expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1);
      expect(useRegistrationRequestStore.getState().requests.r1.status).toBe('pending');

      fireEvent.click(screen.getByRole('button', { name: /Approve/i }));
      await waitFor(() => expect(useRegistrationRequestStore.getState().requests.r1.status).toBe('approved'));
      expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1);
    });

    it('does not add the team twice on a rapid double click', async () => {
      renderCategoryPanel('cat-md');
      const button = screen.getByRole('button', { name: /Approve/i });
      fireEvent.click(button);
      fireEvent.click(button);
      await waitFor(() => expect(useRegistrationRequestStore.getState().requests.r1.status).toBe('approved'));
      expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1);
    });
  });
});

