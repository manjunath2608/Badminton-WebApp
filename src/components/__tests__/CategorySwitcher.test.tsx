import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CategorySwitcher } from '../CategorySwitcher';
import { useTournamentStore } from '../../stores/tournamentStore';
import { usePairStore } from '../../stores/pairStore';
import type { Tournament } from '../../types';

const NOW = '2026-05-01T10:00:00.000Z';

function tournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Spring Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 2, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: NOW, updatedAt: NOW, ...overrides,
  };
}

function Where() {
  return <div data-testid="where">{useLocation().pathname}</div>;
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/tournament/:id/*" element={<><CategorySwitcher variant="mobile" /><Where /></>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CategorySwitcher', () => {
  beforeEach(() => {
    const parent = tournament({ id: 'parent', tournyStyleEnabled: true, childTournamentIds: ['child'] });
    const child = tournament({ id: 'child', parentTournamentId: 'parent', categoryId: 'md', categoryLabel: 'Mens Doubles' });
    useTournamentStore.setState({ tournaments: { parent, child } });
    usePairStore.setState({ pairs: {} });
  });
  afterEach(cleanup);

  it.each(['operations', 'announcements', 'groups', 'courts', 'stats'])('keeps the %s page when switching category', (page) => {
    renderAt(`/tournament/parent/${page}`);
    fireEvent.click(screen.getByRole('button', { name: /mens doubles/i }));
    expect(screen.getByTestId('where').textContent).toBe(`/tournament/child/${page}`);
  });

  it('falls back to Today on an unknown page', () => {
    renderAt('/tournament/parent/nope');
    fireEvent.click(screen.getByRole('button', { name: /mens doubles/i }));
    expect(screen.getByTestId('where').textContent).toBe('/tournament/child/dashboard');
  });

  it.each(['setup', 'share', 'history'])('is hidden on %s', (page) => {
    renderAt(`/tournament/parent/${page}`);
    expect(screen.queryByRole('button', { name: /mens doubles/i })).toBeNull();
  });
});
