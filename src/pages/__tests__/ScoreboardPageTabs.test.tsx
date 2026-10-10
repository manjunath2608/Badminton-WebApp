import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

const tabNames = () => screen.getAllByRole('tab').map((t) => (t.textContent || '').replace(/\d+$/, ''));

describe('ScoreboardPage spectator tabs', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    window.sessionStorage.clear();
    seedPlateWorld();
  });
  afterEach(() => {
    cleanup();
    resetPlateWorld();
  });

  it('shows a compact header and only tabs for sections that have content', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Plate Cup' }).className).toContain('line-clamp-2');
    // Every group match is complete: no schedule, no bracket generated yet.
    expect(tabNames()).toEqual(['Live', 'Groups', 'Results', 'Teams']);
    expect(screen.getByRole('button', { name: 'Share' })).toBeTruthy();
  });

  it('adds Bracket and the Plate tab once those brackets exist, and remembers the selection', () => {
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
    const view = renderPage();
    expect(tabNames()).toEqual(['Live', 'Groups', 'Bracket', 'Silver', 'Results', 'Teams']);

    fireEvent.click(screen.getByRole('tab', { name: /^Groups/ }));
    expect(screen.getByRole('heading', { name: 'Group standings' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Group A' })).toBeTruthy();
    expect(window.sessionStorage.getItem(`spectator-tab:${TID}`)).toBe('groups');

    view.unmount();
    renderPage();
    expect(screen.getByRole('tab', { name: /^Groups/ }).getAttribute('aria-selected')).toBe('true');
  });
});
