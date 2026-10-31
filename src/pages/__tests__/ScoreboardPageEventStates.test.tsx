import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScoreboardPage } from '../ScoreboardPage';
import { TID, resetPlateWorld, seedPlateWorld } from './plateTestWorld';
import { useTournamentStore } from '../../stores/tournamentStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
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

const emptyScore = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };

/** One group match turned back into a match on court. */
function putOnCourt(startedMinutesAgo: number, points = false) {
  const { matches } = useMatchStore.getState();
  const target = Object.values(matches).find((m) => m.groupId === 'g-A') as Match;
  const started: Match = {
    ...target,
    status: 'in_progress',
    startedAt: new Date(Date.now() - startedMinutesAgo * 60_000).toISOString(),
    completedAt: undefined,
    score: points
      ? { ...emptyScore, sets: [{ pair1Points: 7, pair2Points: 3, isComplete: false }] }
      : emptyScore,
  };
  useMatchStore.setState({ matches: { ...matches, [target.id]: started } });
}

describe('ScoreboardPage event states', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof Element.prototype.scrollIntoView;
    seedPlateWorld();
  });
  afterEach(() => {
    cleanup();
    resetPlateWorld();
  });

  it('a finished event shows no Live, no Courts and no registration strip, and says it is finished', () => {
    const tournament = useTournamentStore.getState().tournaments[TID];
    useTournamentStore.setState({ tournaments: { [TID]: { ...tournament, format: 'round_robin' } } });
    renderPage();
    expect(screen.getByTestId('spectator-stats').textContent).toContain('Finished');
    expect(screen.getByTestId('spectator-progress').textContent).toContain('Final results are in');
    expect(screen.queryByRole('heading', { name: 'Live now' })).toBeNull();
    expect(navNames()).not.toContain('Live');
    expect(navNames()).not.toContain('Courts');
    expect(screen.getAllByText('Completed').length).toBeGreaterThan(0);
    expect(screen.queryByText('Registration closed')).toBeNull();
  });

  it('a match that just started is live', () => {
    putOnCourt(5);
    renderPage();
    expect(screen.getByRole('heading', { name: 'Live now' })).toBeTruthy();
    expect(screen.getByTestId('spectator-stats').textContent).toContain('1Live now');
    expect(screen.getByTestId('spectator-progress').textContent).toContain('1 live');
  });

  it('a match stuck in progress with no points for hours is not live', () => {
    putOnCourt(3 * 60);
    renderPage();
    expect(screen.getByText('No matches in progress')).toBeTruthy();
    expect(screen.getByTestId('spectator-progress').textContent).toContain('0 live');
    expect(screen.getByTestId('spectator-progress').textContent).toContain('1 to play');
  });

  it('a long match with points entered stays live', () => {
    putOnCourt(3 * 60, true);
    renderPage();
    expect(screen.queryByText('No matches in progress')).toBeNull();
    expect(screen.getByTestId('spectator-progress').textContent).toContain('1 live');
  });

  it('a withdrawn team is tagged, left out of the team count and cannot be followed', () => {
    const pair = usePairStore.getState().pairs['A4'];
    usePairStore.setState({ pairs: { ...usePairStore.getState().pairs, A4: { ...pair, withdrawn: true } } });
    renderPage();
    expect(screen.getByTestId('spectator-stats').textContent).toContain('7Teams');
    expect(screen.queryAllByRole('button', { name: 'Follow Team A4' })).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: 'Follow Team A3' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Withdrawn').length).toBeGreaterThanOrEqual(2);
  });
});
