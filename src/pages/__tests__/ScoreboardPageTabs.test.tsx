import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScoreboardPage } from '../ScoreboardPage';
import { TID, resetPlateWorld, seedPlateWorld } from './plateTestWorld';
import { useTournamentStore } from '../../stores/tournamentStore';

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
    // Every group match is complete: no schedule, no bracket generated yet.
    expect(navNames()).toEqual(['Live', 'Groups', 'Results', 'Teams']);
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

  it('scrolls to the section when a pill is pressed and marks it current', () => {
    renderPage();
    const pill = within(screen.getByRole('navigation', { name: 'Sections' })).getByRole('button', { name: /^Groups/ });
    fireEvent.click(pill);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(pill.getAttribute('aria-current')).toBe('true');
    expect(document.getElementById('sp-groups')).toBeTruthy();
  });
});
