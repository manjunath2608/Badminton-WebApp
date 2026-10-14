import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { RegistrationRequestsPanel } from '../RegistrationRequestsPanel';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useToastStore } from '../../stores/toastStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { RegistrationRequest, Tournament } from '../../types';
import type { PartnerInterestRequest, SoloRegistrationRequest } from '../../types/registrationRequest';
import { soloPairId } from '../../utils/partnerPairing';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn(() => () => {}),
}));

vi.mock('../../lib/firebase', () => ({ getFirebaseDatabase: vi.fn(() => mocks.db) }));
vi.mock('firebase/database', () => ({
  ref: mocks.ref, set: mocks.set, update: mocks.update, onValue: mocks.onValue,
}));

function authValue(role: 'admin' | 'editor' = 'admin'): AuthContextValue {
  return {
    user: { uid: `${role}-user`, email: `${role}@example.com`, displayName: role } as AuthContextValue['user'],
    appUser: {
      uid: `${role}-user`, email: `${role}@example.com`, displayName: role, photoURL: null, phoneNumber: null,
      role, isOwner: false, createdAt: '2026-05-01T10:00:00.000Z', lastLoginAt: '2026-05-01T10:00:00.000Z',
    },
    loading: false, signInWithGoogle: async () => {}, signInWithEmail: async () => {}, signUpWithEmail: async () => {},
    signOut: async () => {}, isConfigured: true, error: null, clearError: () => {},
  };
}

function tournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

function solo(name: string, phone: string, overrides: Partial<SoloRegistrationRequest> = {}): SoloRegistrationRequest {
  return {
    id: `solo-${name.toLowerCase()}`, tournamentId: 'cat-a', type: 'solo_registration', status: 'approved', teamName: name,
    player1: { name, phone, email: `${name.toLowerCase()}@example.com` },
    requester: { name, phone, email: `${name.toLowerCase()}@example.com` },
    paymentStatus: 'paid', publicConsent: true,
    createdAt: '2026-05-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z', ...overrides,
  };
}

const categories = [{ id: 'cat-a', label: 'Open A' }, { id: 'cat-b', label: 'Open B' }];

function renderPanel(role: 'admin' | 'editor' = 'admin') {
  return render(
    <AuthContext.Provider value={authValue(role)}>
      <RegistrationRequestsPanel tournamentId="cat-a" categories={categories} canManageTeams publicRegistrationTournamentId="root" />
    </AuthContext.Provider>
  );
}

function load(requests: RegistrationRequest[]) {
  useRegistrationRequestStore.setState({ requests: Object.fromEntries(requests.map((r) => [r.id, r])) });
}

describe('Players looking for a partner (organizer panel)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue(undefined);
    usePairStore.setState({ pairs: {} });
    useTournamentStore.setState({
      tournaments: {
        root: tournament({ id: 'root', tournyStyleEnabled: true, childTournamentIds: ['cat-a', 'cat-b'] }),
        'cat-a': tournament({ id: 'cat-a', parentTournamentId: 'root', categoryLabel: 'Open A' }),
        'cat-b': tournament({ id: 'cat-b', parentTournamentId: 'root', categoryLabel: 'Open B' }),
      },
    });
    useToastStore.setState({ toasts: [] });
    load([
      solo('Anna', '+46701111111'),
      solo('Bo', '+46702222222', { paymentStatus: 'unpaid' }),
      solo('Cleo', '+46703333333', { tournamentId: 'cat-b' }),
    ]);
  });
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {} });
    usePairStore.setState({ pairs: {} });
    useRegistrationRequestStore.setState({ requests: {} });
    localStorage.clear();
  });

  const openTab = () => fireEvent.click(screen.getByRole('button', { name: /Looking for a partner/ }));

  it('keeps solo players out of the normal requests list and badges the number of unpaired players', () => {
    renderPanel();
    expect(screen.getByText('No pending requests')).toBeTruthy();
    expect(screen.getByTestId('partner-tab-count').textContent).toBe('3');
    openTab();
    // The category filter starts on the active category; the chips show per-category counts.
    expect(screen.getAllByTestId('unpaired-count').map((el) => el.textContent)).toEqual(['2']);
    fireEvent.click(screen.getByRole('button', { name: /All categories/ }));
    expect(screen.getByRole('heading', { name: 'Anna' })).toBeTruthy();
    expect(screen.getAllByTestId('unpaired-count').map((el) => el.textContent)).toEqual(['2', '1']);
  });

  it('shows contact tools (WhatsApp, email) and per-person payment to organizers', () => {
    renderPanel();
    openTab();
    const anna = screen.getAllByTestId('unpaired-player').find((el) => within(el).queryByRole('heading', { name: 'Anna' }))!;
    expect(within(anna).getByRole('link', { name: 'WhatsApp Anna' }).getAttribute('href')).toContain('wa.me/46701111111');
    expect(within(anna).getByRole('link', { name: 'Email Anna' }).getAttribute('href')).toContain('mailto:anna@example.com');
    expect(within(anna).getByTestId('payment-control').getAttribute('data-payment-state')).toBe('reported_paid');
    expect(within(anna).getByRole('radio', { name: /Reported paid by registrant/ })).toBeTruthy();
    const bo = screen.getAllByTestId('unpaired-player').find((el) => within(el).queryByRole('heading', { name: 'Bo' }))!;
    expect(within(bo).getByTestId('payment-control').getAttribute('data-payment-state')).toBe('unpaid');
  });

  it('lets the organizer mark a waiting player paid right on the card', async () => {
    renderPanel();
    openTab();
    const bo = screen.getAllByTestId('unpaired-player').find((el) => within(el).queryByRole('heading', { name: 'Bo' }))!;
    fireEvent.click(within(bo).getByRole('radio', { name: 'Mark Bo as paid' }));
    expect(useRegistrationRequestStore.getState().requests['solo-bo']).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
      { path: 'registrationRequests/cat-a/solo-bo' },
      expect.objectContaining({ paymentStatus: 'paid', paymentConfirmed: true }),
    ));
    expect(within(bo).getByTestId('payment-control').getAttribute('data-payment-state')).toBe('paid');
  });

  it('shows each person\'s payment on the pair-up card before pairing', () => {
    renderPanel();
    openTab();
    fireEvent.change(screen.getByLabelText('Pair Anna with'), { target: { value: 'solo-bo' } });
    expect(screen.getByTestId('pair-payment-preview').textContent).toContain('Anna: Reported paid · Bo: Unpaid');
  });

  it('marks a team-up request paid from its card', async () => {
    const dee: PartnerInterestRequest = {
      id: 'interest-dee', tournamentId: 'cat-a', type: 'partner_interest', status: 'pending', teamName: 'Dee', targetSoloId: 'solo-anna',
      requester: { name: 'Dee', phone: '+46704444444', email: 'dee@example.com' }, paymentStatus: 'unpaid',
      createdAt: '2026-05-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z',
    };
    load([solo('Anna', '+46701111111'), dee]);
    renderPanel();
    openTab();
    const card = screen.getByTestId('partner-interest');
    fireEvent.click(within(card).getByRole('radio', { name: 'Mark Dee as paid' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
      { path: 'registrationRequests/cat-a/interest-dee' },
      expect.objectContaining({ paymentStatus: 'paid', paymentConfirmed: true }),
    ));
  });

  it('"Unpaid only" hides paid players but keeps them available as pairing partners', () => {
    load([
      solo('Anna', '+46701111111', { paymentStatus: 'paid', paymentConfirmed: true }),
      solo('Bo', '+46702222222', { paymentStatus: 'unpaid' }),
    ]);
    renderPanel();
    openTab();
    fireEvent.click(screen.getByRole('button', { name: /Unpaid only/ }));
    const cards = screen.getAllByTestId('unpaired-player');
    expect(cards).toHaveLength(1);
    expect(within(cards[0]).getByRole('heading', { name: 'Bo' })).toBeTruthy();
    const options = Array.from((screen.getByLabelText('Pair Bo with') as HTMLSelectElement).options).map((option) => option.textContent);
    expect(options.some((text) => text?.startsWith('Anna'))).toBe(true);
  });

  it('pairs two players of the same category: one team, both resolved, paid only if both paid', async () => {
    renderPanel();
    openTab();
    fireEvent.change(screen.getByLabelText('Pair Anna with'), { target: { value: 'solo-bo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pair up Anna' }));
    await waitFor(() => expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1));
    const pair = usePairStore.getState().pairs[soloPairId('solo-anna', 'solo-bo')];
    expect(pair).toMatchObject({
      teamName: 'Anna / Bo', tournamentId: 'cat-a', pairedFromSolo: true, paymentStatus: 'unpaid',
      player1: { phone: '+46701111111', email: 'anna@example.com' },
      player2: { phone: '+46702222222', email: 'bo@example.com' },
    });
    expect(pair.paymentConfirmed).toBeUndefined();
    await waitFor(() => {
      expect(useRegistrationRequestStore.getState().requests['solo-anna']).toMatchObject({ status: 'approved', pairedPairId: pair.id });
      expect(useRegistrationRequestStore.getState().requests['solo-bo']).toMatchObject({ status: 'approved', pairedPairId: pair.id });
    });
    // They disappear from the waiting list.
    expect(screen.queryByRole('heading', { name: 'Anna' })).toBeNull();
    expect(screen.getByTestId('partner-tab-count').textContent).toBe('1');
  });

  it('only offers players of the same category to pair with', () => {
    renderPanel();
    openTab();
    const select = screen.getByLabelText('Pair Anna with') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Choose a player', 'Bo (Unpaid)']);
  });

  it('approves a team-up request: pairs the listed player with the requester and resolves both', async () => {
    const interest: PartnerInterestRequest = {
      id: 'interest-dan', tournamentId: 'cat-a', type: 'partner_interest', status: 'pending', teamName: 'Dan',
      targetSoloId: 'solo-anna', requester: { name: 'Dan', phone: '+46704444444', email: 'dan@example.com' },
      paymentStatus: 'paid', createdAt: '2026-05-02T10:00:00.000Z', updatedAt: '2026-05-02T10:00:00.000Z',
    };
    load([solo('Anna', '+46701111111'), interest]);
    renderPanel();
    openTab();
    expect(screen.getByText('Dan wants to team up with Anna')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Approve and pair/ }));
    await waitFor(() => expect(Object.values(usePairStore.getState().pairs)).toHaveLength(1));
    const pair = usePairStore.getState().pairs[soloPairId('solo-anna', 'interest-dan')];
    expect(pair).toMatchObject({ teamName: 'Anna / Dan', paymentStatus: 'paid', pairedFromSolo: true });
    await waitFor(() => {
      expect(useRegistrationRequestStore.getState().requests['interest-dan']).toMatchObject({ status: 'approved', pairedPairId: pair.id });
      expect(useRegistrationRequestStore.getState().requests['solo-anna']).toMatchObject({ pairedPairId: pair.id });
    });
  });

  it('disables Approve and pair when the listed player is no longer waiting (stale)', () => {
    const interest: PartnerInterestRequest = {
      id: 'interest-dan', tournamentId: 'cat-a', type: 'partner_interest', status: 'pending', teamName: 'Dan',
      targetSoloId: 'solo-anna', requester: { name: 'Dan', phone: '+46704444444', email: 'dan@example.com' },
      createdAt: '2026-05-02T10:00:00.000Z', updatedAt: '2026-05-02T10:00:00.000Z',
    };
    load([solo('Anna', '+46701111111', { status: 'rejected' }), interest]);
    renderPanel();
    openTab();
    expect((screen.getByRole('button', { name: /Approve and pair/ }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/no longer waiting for a partner/)).toBeTruthy();
  });

  it('removes a player from the waiting list with a reason', async () => {
    renderPanel();
    openTab();
    const anna = screen.getAllByTestId('unpaired-player').find((el) => within(el).queryByRole('heading', { name: 'Anna' }))!;
    fireEvent.click(within(anna).getByRole('button', { name: /Remove from waiting list/ }));
    fireEvent.change(within(anna).getByLabelText('Reason for removing Anna'), { target: { value: 'Found a partner' } });
    fireEvent.click(within(anna).getByRole('button', { name: /Confirm removal/ }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
      { path: 'registrationRequests/cat-a/solo-anna' },
      expect.objectContaining({ status: 'rejected', rejectionReason: 'Found a partner' })
    ));
    expect(screen.queryByRole('heading', { name: 'Anna' })).toBeNull();
  });

  it('moves a player to another category, where they then count and can be paired', async () => {
    renderPanel();
    openTab();
    fireEvent.click(screen.getByRole('button', { name: /All categories/ }));
    fireEvent.change(screen.getByLabelText('Category for Anna'), { target: { value: 'cat-b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Move Anna' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
      { path: 'registrationRequests/cat-a/solo-anna' }, expect.objectContaining({ categoryId: 'cat-b' })
    ));
    await waitFor(() => expect(screen.getAllByTestId('unpaired-count').map((el) => el.textContent)).toEqual(['1', '2']));
  });

  it('accepts a new (pending) solo player onto the waiting list', async () => {
    load([solo('Eva', '+46705555555', { status: 'pending' })]);
    renderPanel();
    openTab();
    fireEvent.click(screen.getByRole('button', { name: /Accept to waiting list/ }));
    await waitFor(() => expect(useRegistrationRequestStore.getState().requests['solo-eva'].status).toBe('approved'));
    expect(Object.keys(usePairStore.getState().pairs)).toHaveLength(0);
  });

  it('warns and blocks pairing for someone who is already in a team', () => {
    usePairStore.setState({ pairs: { p: {
      id: 'p', teamName: 'Zed / Anna', tournamentId: 'cat-a', isActive: true, createdAt: '',
      player1: { id: 'a', name: 'Zed' }, player2: { id: 'b', name: 'Anna', phone: '+46701111111' },
    } } });
    renderPanel();
    openTab();
    expect(screen.getByText(/Already in a team/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Pair Anna with'), { target: { value: 'solo-bo' } });
    expect((screen.getByRole('button', { name: 'Pair up Anna' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
