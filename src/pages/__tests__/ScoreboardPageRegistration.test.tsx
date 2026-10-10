import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ScoreboardPage } from '../ScoreboardPage';
import { TID, resetPlateWorld, seedPlateWorld } from './plateTestWorld';
import { useMatchStore } from '../../stores/matchStore';
import { useGroupStore } from '../../stores/groupStore';

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/follow`]}>
      <Routes>
        <Route path="/tournament/:id/follow" element={<ScoreboardPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('ScoreboardPage phases', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = (() => undefined) as typeof Element.prototype.scrollIntoView;
  });
  afterEach(() => {
    cleanup();
    resetPlateWorld();
  });

  it('shows the registration landing (no zero tiles, no live section) while no matches exist', () => {
    seedPlateWorld(undefined, 'registration');
    useMatchStore.setState({ matches: {} });
    useGroupStore.setState({ groups: {} });
    renderPage();
    expect(screen.getByTestId('registration-landing')).toBeTruthy();
    expect(screen.queryByTestId('spectator-stats')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Live now' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Registered teams' })).toBeTruthy();
  });

  it('keeps the event hub once matches exist', () => {
    seedPlateWorld(undefined, 'group_stage');
    renderPage();
    expect(screen.queryByTestId('registration-landing')).toBeNull();
    expect(screen.getByTestId('spectator-stats')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Live now' })).toBeTruthy();
  });
});
