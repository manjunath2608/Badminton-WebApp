import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CategoryRegistrationView } from '../CategoryRegistrationView';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useToastStore } from '../../stores/toastStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Pair, Tournament } from '../../types';
import type { UserRole } from '../../types/auth';

function t(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Spring Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

function pair(overrides: Partial<Pair> = {}): Pair {
  return {
    id: 'p1', teamName: 'Alice / Bob', tournamentId: 'md', isActive: true, createdAt: '2026-05-01T10:00:00.000Z',
    player1: { id: 'a', name: 'Alice', phone: '+46701234567', email: 'alice@example.com' },
    player2: { id: 'b', name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
    paymentStatus: 'paid',
    ...overrides,
  };
}

function auth(role: UserRole): AuthContextValue {
  return {
    user: { uid: 'u', email: 'u@example.com', displayName: role } as AuthContextValue['user'],
    appUser: { uid: 'u', email: 'u@example.com', displayName: role, photoURL: null, phoneNumber: null, role, isOwner: false, createdAt: '', lastLoginAt: '' },
    loading: false,
    signInWithGoogle: async () => {}, signInWithEmail: async () => {}, signUpWithEmail: async () => {}, signOut: async () => {},
    isConfigured: true, error: null, clearError: () => {},
  };
}

function seed(extra: { pairs?: Record<string, Pair>; mdStatus?: Tournament['status'] } = {}) {
  const root = t({
    id: 'root', tournyStyleEnabled: true, childTournamentIds: ['md', 'xd'],
    tournyStyleCategories: [{ id: 'c-md', name: "Men's Doubles - Intermediate", isActive: true }, { id: 'c-xd', name: 'Mixed Doubles - Beginner', isActive: true }],
  });
  useTournamentStore.setState({
    tournaments: {
      root,
      md: t({ id: 'md', parentTournamentId: 'root', categoryId: 'c-md', categoryLabel: "Men's Doubles - Intermediate", status: extra.mdStatus ?? 'registration' }),
      xd: t({ id: 'xd', parentTournamentId: 'root', categoryId: 'c-xd', categoryLabel: 'Mixed Doubles - Beginner' }),
    },
  });
  usePairStore.setState({
    pairs: extra.pairs ?? {
      p1: pair(),
      p2: pair({
        id: 'p2', teamName: 'Cy / Di', tournamentId: 'xd', paymentStatus: undefined,
        player1: { id: 'c', name: 'Cy', phone: '+46730000001', email: 'cy@example.com' },
        player2: { id: 'd', name: 'Di', phone: '+46730000002', email: 'di@example.com' },
      }),
    },
  });
  return root;
}

function renderView(role: UserRole, entry = '/') {
  const root = seed();
  return render(
    <AuthContext.Provider value={auth(role)}>
      <MemoryRouter initialEntries={[entry]}>
        <CategoryRegistrationView tournament={root} />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe('CategoryRegistrationView contacts and moving teams', () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [] });
  });
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    localStorage.clear();
  });

  it('shows organizers both players\' contacts with WhatsApp and mailto links', () => {
    renderView('editor');
    // Contacts are collapsed by default and open from the team row's "Contacts" disclosure.
    expect(screen.queryByRole('link', { name: 'WhatsApp Alice' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Contacts' }));
    expect(screen.getByRole('link', { name: 'WhatsApp Alice' }).getAttribute('href')).toContain('https://wa.me/46701234567');
    expect(screen.getByRole('link', { name: 'WhatsApp Bob' }).getAttribute('href')).toContain('https://wa.me/46729876543');
    expect(screen.getByRole('link', { name: 'Email Alice' }).getAttribute('href')).toContain('mailto:alice@example.com');
    expect(screen.getByRole('link', { name: 'Email Bob' }).getAttribute('href')).toContain('mailto:bob@example.com');
    expect(screen.getByText('+46 70 123 45 67')).toBeTruthy();
  });

  it('never renders contact details or contact actions for viewers', () => {
    renderView('viewer');
    expect(screen.getByText('Alice')).toBeTruthy();
    expect(screen.queryByText('alice@example.com')).toBeNull();
    expect(screen.queryByText('+46 70 123 45 67')).toBeNull();
    expect(screen.queryByRole('link', { name: /WhatsApp/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Copy all emails/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Export contacts CSV/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Move .* to category/ })).toBeNull();
  });

  it('copies all emails (comma separated) for the category and for the whole tournament', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderView('editor');

    // Contacts and export live in the Teams header overflow sheet.
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    fireEvent.click(screen.getByRole('button', { name: 'Contacts & export' }));

    const category = screen.getByRole('group', { name: /Contact all teams in this category/ });
    fireEvent.click(within(category).getByRole('button', { name: /Copy all emails \(2\)/ }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('alice@example.com, bob@example.com'));

    fireEvent.click(within(category).getByRole('button', { name: /Copy all WhatsApp numbers \(2\)/ }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('+46701234567\n+46729876543'));

    const everyone = screen.getByRole('group', { name: /Contact all teams in this tournament/ });
    fireEvent.click(within(everyone).getByRole('button', { name: /Copy all emails \(4\)/ }));
    await waitFor(() => expect(writeText).toHaveBeenLastCalledWith('alice@example.com, bob@example.com, cy@example.com, di@example.com'));
    expect(within(everyone).getByRole('button', { name: /Export contacts CSV/ })).toBeTruthy();
  });

  it('moves a team to another category of the event', async () => {
    renderView('editor');
    fireEvent.click(screen.getByRole('button', { name: 'Move Alice / Bob to category…' }));
    const dialog = screen.getByRole('dialog');
    const move = within(dialog).getByRole('button', { name: 'Move team' }) as HTMLButtonElement;
    expect(move.disabled).toBe(true);

    fireEvent.change(within(dialog).getByLabelText('New category'), { target: { value: 'xd' } });
    expect(move.disabled).toBe(false);
    fireEvent.click(move);

    await waitFor(() => expect(usePairStore.getState().pairs.p1.tournamentId).toBe('xd'));
    expect(usePairStore.getState().pairs.p1.requestedCategoryId).toBe('md');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('blocks the move with a clear reason once the team is in a group', () => {
    useGroupStore.setState({
      groups: { g1: { id: 'g1', tournamentId: 'md', name: 'A', pairIds: ['p1', 'p3'], matchIds: [], createdAt: '' } },
    });
    renderView('editor');
    fireEvent.click(screen.getByRole('button', { name: 'Move Alice / Bob to category…' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('New category'), { target: { value: 'xd' } });
    expect(within(dialog).getByRole('alert').textContent).toMatch(/already in generated groups or matches/);
    expect((within(dialog).getByRole('button', { name: 'Move team' }) as HTMLButtonElement).disabled).toBe(true);
    expect(usePairStore.getState().pairs.p1.tournamentId).toBe('md');
  });

  it('blocks the move when the destination already has the same players', () => {
    renderView('editor');
    usePairStore.setState((state) => ({
      pairs: { ...state.pairs, dup: pair({ id: 'dup', teamName: 'Bob / Alice', tournamentId: 'xd', player1: { id: 'q', name: 'bob' }, player2: { id: 'r', name: 'ALICE' } }) },
    }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Alice / Bob to category…' }));
    fireEvent.change(within(screen.getByRole('dialog')).getByLabelText('New category'), { target: { value: 'xd' } });
    expect(within(screen.getByRole('dialog')).getByRole('alert').textContent).toMatch(/already registered in Mixed Doubles - Beginner/);
  });
});
