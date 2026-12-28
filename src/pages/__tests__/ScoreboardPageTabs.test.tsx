import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScoreboardPage } from '../ScoreboardPage';
import { TID, resetPlateWorld, seedPlateWorld } from './plateTestWorld';
import { useTournamentStore } from '../../stores/tournamentStore';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import type { Match } from '../../types';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/follow`]}>
      <Routes>
        <Route path="/tournament/:id/follow" element={<ScoreboardPage />} />
      </Routes>
    </MemoryRouter>
  );
}

const navNames = () => within(screen.getByRole('navigation', { name: 'Sections' }))
  .getAllByRole('button')
  .map((b) => (b.textContent || '').replace(/\d+$/, ''));

describe('ScoreboardPage spectator hub', () => {
  let scrollIntoView: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView as unknown as typeof Element.prototype.scrollIntoView;
    seedPlateWorld();
  });
  afterEach(() => {
    cleanup();
    resetPlateWorld();
  });

  it('shows a modest title, stat tiles, progress, and nav entries only for sections with content', () => {
    renderPage();
    const h1 = screen.getByRole('heading', { level: 1, name: 'Plate Cup' });
    expect(h1.className).not.toMatch(/text-(4xl|5xl)/);
    expect(screen.getByTestId('spectator-stats').textContent).toContain('Matches played');
    expect(screen.getByRole('progressbar', { name: 'Tournament progress' })).toBeTruthy();
    // Every group match is complete: the live draw is visible before the official bracket is stored.
    expect(navNames()).toEqual(['Live', 'Groups', 'Bracket', 'Results', 'Teams']);
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('renders every section at once (no hidden tabs) and adds Bracket and Plate pills when those exist', () => {
    const tournament = useTournamentStore.getState().tournaments[TID];
    const slot = (id: string, stage: 'final') => ({ id, stage, position: 0 });
    useTournamentStore.setState({
      tournaments: {
        [TID]: {
          ...tournament,
          knockoutBracket: { id: 'kb', tournamentId: TID, createdAt: 'x', slots: [slot('mf', 'final')] },
          plateBracket: { id: 'pb', tournamentId: TID, createdAt: 'x', slots: [slot('pf', 'final')] },
        },
      },
    });
    renderPage();
    expect(navNames()).toEqual(['Live', 'Groups', 'Bracket', 'Silver', 'Results', 'Teams']);
    expect(screen.getByRole('heading', { name: 'Group standings' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Group A' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Results' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Teams' })).toBeTruthy();
  });

  it('before the event starts nothing reads as live, even a match started by mistake', () => {
    const tournament = useTournamentStore.getState().tournaments[TID];
    useTournamentStore.setState({ tournaments: { [TID]: { ...tournament, date: '2099-10-31', startsAt: '2099-10-31T10:00:00' } } });
    renderPage();
    expect(navNames()).not.toContain('Live');
    expect(screen.queryByRole('heading', { name: 'Live now' })).toBeNull();
    expect(screen.getByTestId('spectator-stats').textContent).toContain('10:00StartsSat 31 Oct');
    expect(screen.queryByText('Live')).toBeNull();
    // results played before the day do not count: every group shows 0 played and no qualification marks
    expect(screen.queryByRole('heading', { name: 'Results' })).toBeNull();
    expect(screen.queryByText('Qualified')).toBeNull();
  });

  it('Courts board: each group plays on its own court in round order, no times', () => {
    const scheduled = (m: Match, round: number, courtId?: string): Match => ({
      ...m, round, status: 'scheduled', courtId,
      score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false },
    });
    const { matches } = useMatchStore.getState();
    const a = Object.values(matches).filter((m) => m.groupId === 'g-A');
    useCourtStore.setState({ courts: {
      c6: { id: 'c6', tournamentId: TID, name: 'Court 6', status: 'available', matchesPlayed: 0 },
      c10: { id: 'c10', tournamentId: TID, name: 'Court 10', status: 'available', matchesPlayed: 0 },
    } });
    const group = useGroupStore.getState().groups['g-A'];
    useGroupStore.setState({ groups: { ...useGroupStore.getState().groups, 'g-A': { ...group, courtId: 'c6' } } });
    // Rounds given out of order on purpose; the third match has no court of its own (uses the group court).
    useMatchStore.setState({ matches: {
      ...matches,
      [a[0].id]: scheduled(a[0], 3, 'c6'),
      [a[1].id]: scheduled(a[1], 1, 'c6'),
      [a[2].id]: scheduled(a[2], 2),
    } });
    renderPage();
    expect(navNames()).toContain('Courts');
    const card = screen.getAllByTestId('court-card')[0];
    expect(within(card).getByRole('heading', { name: 'Court 6' })).toBeTruthy();
    const rows = within(card).getAllByRole('listitem').map((li) => li.textContent || '');
    const name = (m: Match) => `Team ${m.pair1Id}vsTeam ${m.pair2Id}`;
    expect(rows[0]).toContain(name(a[1]));
    expect(rows[0].startsWith('Next')).toBe(true);
    expect(rows[1]).toContain(name(a[2]));
    expect(rows[2]).toContain(name(a[0]));
    expect(screen.queryByText(/Time to be announced/)).toBeNull();
  });

  it('scrolls to the section when a pill is pressed and marks it current', () => {
    renderPage();
    const pill = within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('button', { name: /^Groups/ });
    fireEvent.click(pill);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(pill.getAttribute('aria-current')).toBe('true');
    expect(document.getElementById('sp-groups')).toBeTruthy();
  });

  it('Display mode goes fullscreen, keeps the screen awake, and exits cleanly', async () => {
    const release = vi.fn().mockResolvedValue(undefined);
    const request = vi.fn().mockResolvedValue({ release, addEventListener: vi.fn() });
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    Element.prototype.requestFullscreen = requestFullscreen as unknown as typeof Element.prototype.requestFullscreen;
    const exitFullscreen = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(document, 'exitFullscreen', { value: exitFullscreen, configurable: true });
    Object.defineProperty(document, 'fullscreenElement', { value: document.body, configurable: true });

    renderPage();
    const toggle = screen.getByTestId('display-mode-toggle');
    expect(toggle.getAttribute('aria-label')).toBe('Display mode');
    fireEvent.click(toggle);
    expect(requestFullscreen).toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith('screen');
    expect(screen.getByTestId('display-mode-toggle').getAttribute('aria-label')).toBe('Exit display mode');
    expect(document.querySelector('.sp-display')).toBeTruthy();

    fireEvent.click(screen.getByTestId('display-mode-toggle'));
    expect(exitFullscreen).toHaveBeenCalled();
    expect(screen.getByTestId('display-mode-toggle').getAttribute('aria-label')).toBe('Display mode');
    expect(document.querySelector('.sp-display')).toBeNull();
  });
});
