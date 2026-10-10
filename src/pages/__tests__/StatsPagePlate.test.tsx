import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { useMatchStore } from '../../stores/matchStore';
import type { Match } from '../../types';
import { StatsPage } from '../StatsPage';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';

describe('StatsPage with plate matches', () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  afterEach(() => { cleanup(); resetPlateWorld(); });

  it('counts completed plate matches in team stats and in the completed total', () => {
    seedPlateWorld();
    const plateMatch: Match = {
      id: 'plate-sf', tournamentId: TID, pair1Id: 'A3', pair2Id: 'B4', stage: 'semifinal', bracket: 'plate', status: 'completed', createdAt: 'x',
      score: {
        sets: [{ pair1Points: 21, pair2Points: 15, isComplete: true, winnerId: 'A3' }],
        setsWonByPair1: 1, setsWonByPair2: 0, totalPointsPair1: 21, totalPointsPair2: 15, isComplete: true, winnerId: 'A3',
      },
    };
    useMatchStore.getState().addMatches([plateMatch]);
    render(
      <MemoryRouter initialEntries={[`/tournament/${TID}/stats`]}>
        <Routes><Route path="/tournament/:id/stats" element={<StatsPage />} /></Routes>
      </MemoryRouter>
    );
    // 12 group matches + 1 plate match
    expect(screen.getByText(/13 matches completed across 8 pairs/)).toBeTruthy();
    const row = (name: string) => screen.getAllByText(name).map((el) => el.closest('tr')).find((tr) => tr)!;
    const cells = (name: string) => Array.from(row(name).querySelectorAll('td')).map((td) => td.textContent);
    // Team A3: 3 group matches (1 win) + the plate win = played 4, won 2, lost 2
    expect(cells('Team A3').slice(2, 5)).toEqual(['4', '2', '2']);
    // Team B4: 3 group losses + the plate loss
    expect(cells('Team B4').slice(2, 5)).toEqual(['4', '0', '4']);
  });
});
