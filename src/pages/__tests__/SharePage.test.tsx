import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { SharePage } from '../SharePage';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { authWrapper } from '../../test/authHarness';
import type { Tournament } from '../../types';
import type { UserRole } from '../../types/auth';

const NOW = '2026-05-01T10:00:00.000Z';
const TID = 'tournament-1';

function seed() {
  const tournament: Tournament = {
    id: TID, name: 'Spring Cup', date: '2026-05-02', venue: 'Main Hall', numberOfCourts: 1, status: 'group_stage',
    format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true, knockoutFormat: 'bracket' },
    createdAt: NOW, updatedAt: NOW,
  };
  useTournamentStore.setState({ tournaments: { [TID]: tournament }, activeTournamentId: TID });
}

function renderShare(role: UserRole) {
  const Wrapper = authWrapper(role);
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/share`]}>
      <Wrapper>
        <Routes>
          <Route path="/tournament/:id/share" element={<SharePage />} />
        </Routes>
      </Wrapper>
    </MemoryRouter>,
  );
}

beforeEach(seed);
afterEach(() => {
  cleanup();
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  usePairStore.setState({ pairs: {} });
  useGroupStore.setState({ groups: {} });
  useMatchStore.setState({ matches: {} });
  useCourtStore.setState({ courts: {} });
});

describe('SharePage', () => {
  it.each<UserRole>(['owner', 'admin', 'editor'])('%s gets the two public link cards with copy, open and a QR code', (role) => {
    renderShare(role);
    expect(screen.getByRole('heading', { level: 2, name: 'Share' })).toBeTruthy();
    for (const label of ['Spectator view', 'Registration & check-in']) {
      expect(screen.getByRole('heading', { level: 3, name: new RegExp(label) })).toBeTruthy();
      expect(screen.getByAltText(`QR for ${label}`)).toBeTruthy();
      expect(screen.getByRole('link', { name: `Open ${label}` })).toBeTruthy();
    }
    expect(screen.getAllByRole('button', { name: 'Copy link' }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('Public').length).toBeGreaterThanOrEqual(2);
  });

  it('uses no emoji in titles', () => {
    renderShare('owner');
    expect(document.body.textContent ?? '').not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('keeps organizer-only links in a separate, labelled group inside "More links"', () => {
    renderShare('owner');
    const more = screen.getByRole('button', { name: /More links/ });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(more);
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const panel = screen.getByRole('region', { name: /More links/ });
    expect(within(panel).getByText('Organizers only')).toBeTruthy();
    expect(within(panel).getByText('Login required')).toBeTruthy();
    expect(within(panel).getByText('Organizer dashboard')).toBeTruthy();
    expect(within(panel).getByText('Statistics')).toBeTruthy();
    expect(within(panel).getByText('Print bracket')).toBeTruthy();
    // The two public cards never carry the organizers-only label.
    expect(screen.getAllByText('Organizers only')).toHaveLength(1);
  });

  it('is the one home for print and export', () => {
    renderShare('owner');
    const card = screen.getByRole('region', { name: 'Print & export' });
    expect(within(card).getByRole('link', { name: /Print bracket/ })).toBeTruthy();
    expect(within(card).getByRole('button', { name: /Export schedule/ })).toBeTruthy();
    expect(within(card).getByRole('button', { name: /Export results CSV/ })).toBeTruthy();
  });

  it('shows the poster QR (inline on desktop widths)', () => {
    renderShare('owner');
    expect(screen.getByAltText('Large QR code')).toBeTruthy();
  });

  it.each<UserRole>(['scorekeeper', 'viewer'])('%s gets the restricted state and no links', (role) => {
    renderShare(role);
    expect(screen.getByText('Sharing is unavailable for this role')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    expect(screen.queryByAltText(/^QR for/)).toBeNull();
  });

  it('an event made of categories counts their teams and matches, not its own empty ones', () => {
    const parent = useTournamentStore.getState().tournaments[TID];
    useTournamentStore.setState({ tournaments: {
      [TID]: { ...parent, tournyStyleEnabled: true, childTournamentIds: ['cat-1'] },
      'cat-1': { ...parent, id: 'cat-1', parentTournamentId: TID, categoryLabel: "Men's" },
    } });
    const player = (n: string) => ({ id: n, name: n });
    usePairStore.setState({ pairs: {
      a: { id: 'a', teamName: 'A', tournamentId: 'cat-1', isActive: true, createdAt: NOW, player1: player('a1'), player2: player('a2') },
      b: { id: 'b', teamName: 'B', tournamentId: 'cat-1', isActive: true, createdAt: NOW, player1: player('b1'), player2: player('b2') },
    } });
    useMatchStore.setState({ matches: {
      m1: { id: 'm1', tournamentId: 'cat-1', pair1Id: 'a', pair2Id: 'b', stage: 'group', status: 'completed', createdAt: NOW,
        score: { sets: [], setsWonByPair1: 1, setsWonByPair2: 0, totalPointsPair1: 21, totalPointsPair2: 10, isComplete: true, winnerId: 'a' } },
    } as never });
    renderShare('owner');
    expect(screen.getByText('2 teams')).toBeTruthy();
    expect(screen.getByText('1/1 matches played')).toBeTruthy();
  });
});
