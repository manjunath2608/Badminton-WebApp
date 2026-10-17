import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PaymentsStrip } from '../PaymentsStrip';
import { usePairStore } from '../../../stores/pairStore';
import { useRegistrationRequestStore } from '../../../stores/registrationRequestStore';
import { useTournamentStore } from '../../../stores/tournamentStore';
import { authWrapper } from '../../../test/authHarness';
import type { Pair, Tournament } from '../../../types';
import type { UserRole } from '../../../types/auth';

const NOW = '2026-05-01T10:00:00.000Z';
const TO = '/tournament/root/registration?view=teams&filter=unpaid';

function tournament(id: string, overrides: Partial<Tournament> = {}): Tournament {
  return {
    id, name: id, date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}
function pair(id: string, overrides: Partial<Pair> = {}): Pair {
  return {
    id, teamName: id, tournamentId: 'cat-a', isActive: true, createdAt: NOW,
    player1: { id: `${id}1`, name: `${id} one`, email: `${id}@example.com` },
    player2: { id: `${id}2`, name: `${id} two` }, ...overrides,
  };
}

function renderStrip(role: UserRole | null, ids: string[] = ['cat-a']) {
  const Wrapper = authWrapper(role);
  return render(<MemoryRouter><Wrapper><PaymentsStrip tournamentIds={ids} to={TO} /></Wrapper></MemoryRouter>);
}

beforeEach(() => {
  useTournamentStore.setState({
    tournaments: {
      root: tournament('root', { tournyStyleEnabled: true, childTournamentIds: ['cat-a'], registrationInfo: { entryFeePerTeam: 300 } } as Partial<Tournament>),
      'cat-a': tournament('cat-a', { parentTournamentId: 'root', categoryId: 'open' }),
    },
  });
  usePairStore.setState({
    pairs: {
      t1: pair('t1', { paymentStatus: 'paid', paymentConfirmed: true }),
      t2: pair('t2', { paymentStatus: 'paid', paymentConfirmed: true }),
      t3: pair('t3'),
    },
  });
  useRegistrationRequestStore.setState({ requests: {} });
});
afterEach(() => {
  cleanup();
  useTournamentStore.setState({ tournaments: {} });
  usePairStore.setState({ pairs: {} });
  useRegistrationRequestStore.setState({ requests: {} });
});

describe('PaymentsStrip', () => {
  it.each<UserRole>(['owner', 'admin'])('%s sees one linked row: "n of m paid · collected of expected SEK"', (role) => {
    renderStrip(role);
    const link = screen.getByRole('link', { name: /Payments/ });
    expect(link.getAttribute('href')).toBe(TO);
    expect(link.textContent).toMatch(/2 of 3 paid/);
    expect(link.textContent).toMatch(/600 of 900\s*SEK/);
    expect(link.textContent).toContain('Review');
  });

  it('flags attention while somebody has not paid, ok when everyone has', () => {
    renderStrip('owner');
    expect((document.querySelector('[data-status]') as HTMLElement).getAttribute('data-status')).toBe('attention');
    cleanup();
    usePairStore.setState({ pairs: { t1: pair('t1', { paymentStatus: 'paid', paymentConfirmed: true }) } });
    renderStrip('owner');
    expect((document.querySelector('[data-status]') as HTMLElement).getAttribute('data-status')).toBe('ok');
  });

  it.each<UserRole | null>(['editor', 'scorekeeper', 'viewer', null])('%s gets NOTHING (no row, no payments text, no SEK)', (role) => {
    const { container } = renderStrip(role);
    expect(container.innerHTML).toBe('');
    expect(screen.queryByText(/Payments/)).toBeNull();
    expect(screen.queryByText(/SEK/)).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('renders nothing when nobody is counted yet, even for the owner', () => {
    usePairStore.setState({ pairs: {} });
    const { container } = renderStrip('owner');
    expect(container.innerHTML).toBe('');
  });

  it('only counts the tournament ids it is given', () => {
    const { container } = renderStrip('owner', ['somewhere-else']);
    expect(container.innerHTML).toBe('');
  });
});
