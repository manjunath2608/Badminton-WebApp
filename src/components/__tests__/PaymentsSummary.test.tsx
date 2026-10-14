import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PaymentsSummary } from '../PaymentsSummary';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Pair, Tournament } from '../../types';
import { authWrapper } from '../../test/authHarness';
import type { SoloRegistrationRequest } from '../../types/registrationRequest';

const now = '2026-05-01T10:00:00.000Z';
function tournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}
function pair(id: string, overrides: Partial<Pair> = {}): Pair {
  return {
    id, teamName: id, tournamentId: 'cat-a', isActive: true, createdAt: now,
    player1: { id: `${id}1`, name: `${id} one`, phone: id === 't3' ? '+46701234567' : undefined, email: `${id}@example.com` },
    player2: { id: `${id}2`, name: `${id} two` }, ...overrides,
  };
}
const solo: SoloRegistrationRequest = {
  id: 's1', tournamentId: 'cat-a', type: 'solo_registration', status: 'approved', teamName: 'Eve',
  player1: { name: 'Eve', email: 'eve@example.com' }, requester: { name: 'Eve', email: 'eve@example.com' },
  paymentStatus: 'unpaid', publicConsent: false, createdAt: now, updatedAt: now,
};

describe('PaymentsSummary', () => {
  beforeEach(() => {
    useTournamentStore.setState({
      tournaments: {
        root: tournament({ id: 'root', tournyStyleEnabled: true, childTournamentIds: ['cat-a'], registrationInfo: { entryFeePerTeam: 300 } } as Partial<Tournament>),
        'cat-a': tournament({ id: 'cat-a', parentTournamentId: 'root', categoryId: 'open' }),
      },
    });
    usePairStore.setState({
      pairs: {
        t1: pair('t1', { paymentStatus: 'paid', paymentConfirmed: true }),
        t2: pair('t2', { paymentStatus: 'paid' }),
        t3: pair('t3'),
      },
    });
    useRegistrationRequestStore.setState({ requests: { s1: solo } });
  });
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {} });
    usePairStore.setState({ pairs: {} });
    useRegistrationRequestStore.setState({ requests: {} });
  });

  it('shows counts and collected vs expected SEK to organizers', () => {
    render(<PaymentsSummary tournamentIds={['cat-a']} />);
    expect(screen.getByTestId('payments-paid').textContent).toContain('1');
    expect(screen.getByTestId('payments-reported').textContent).toContain('1');
    expect(screen.getByTestId('payments-unpaid').textContent).toContain('2');
    const amounts = screen.getByTestId('payments-amounts').textContent?.replace(/\s/g, ' ') ?? '';
    // 3 teams x 300 + 1 solo x 150 = 1 050 expected; one confirmed team = 300 collected; 300 reported.
    expect(amounts).toMatch(/Collected 300 SEK of 1 050 SEK expected/);
    expect(amounts).toContain('+ 300 SEK reported');
  });

  it('copies WhatsApp numbers and emails of unpaid people only', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<PaymentsSummary tournamentIds={['cat-a']} />);
    fireEvent.click(screen.getByRole('button', { name: /Copy WhatsApp numbers of unpaid \(1\)/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('+46701234567'));
    fireEvent.click(screen.getByRole('button', { name: /Copy emails of unpaid \(2\)/ }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('t3@example.com, eve@example.com'));
  });

  it.each(['owner', 'admin'] as const)('shows the summary to %s', (role) => {
    render(<PaymentsSummary tournamentIds={['cat-a']} />, { wrapper: authWrapper(role) });
    expect(screen.getByTestId('payments-amounts')).toBeTruthy();
  });

  it.each(['editor', 'scorekeeper', 'viewer', null] as const)('renders nothing for %s: no totals, counts or copy helpers', (role) => {
    const { container } = render(<PaymentsSummary tournamentIds={['cat-a']} subscribe />, { wrapper: authWrapper(role) });
    expect(container.textContent).toBe('');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
