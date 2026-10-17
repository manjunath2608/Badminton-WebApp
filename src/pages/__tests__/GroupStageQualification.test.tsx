import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { useMatchStore } from '../../stores/matchStore';
import { GroupStagePage } from '../GroupStagePage';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';

function renderGroups() {
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/groups`]}>
      <Routes><Route path="/tournament/:id/groups" element={<GroupStagePage />} /></Routes>
    </MemoryRouter>
  );
}

describe('GroupStagePage qualification badges', () => {
  beforeAll(() => {
    // Standings live in ScrollableTable, which observes its own size.
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  afterEach(() => { cleanup(); resetPlateWorld(); });

  it('labels main qualifiers, plate teams (with the plate label) and eliminated teams', () => {
    seedPlateWorld({ plateEnabled: true, plateLabel: 'Silver', plateMaxRank: 3 });
    renderGroups();
    expect(screen.getAllByText('Qualified (main)')).toHaveLength(4);
    expect(screen.getAllByText('Silver bracket')).toHaveLength(2);
    expect(screen.getAllByText('Eliminated')).toHaveLength(2);
    expect(screen.queryByText(/Tied/)).toBeNull();
  });

  it('shows Eliminated for non-qualifiers when the plate is off', () => {
    seedPlateWorld({});
    renderGroups();
    expect(screen.getAllByText('Qualified (main)')).toHaveLength(4);
    expect(screen.getAllByText('Eliminated')).toHaveLength(4);
    expect(screen.queryByText(/bracket$/)).toBeNull();
  });

  it('flags unresolved ties and warns when a tie straddles the cut line', () => {
    seedPlateWorld({ plateEnabled: true });
    // Group A: A1>A2, A2>A3, A3>A1 (three-way tie for ranks 1-3), everyone beats A4.
    const flipped = useMatchStore.getState().matches['m-A1-A3'];
    const winner = flipped.pair2Id;
    useMatchStore.getState().addMatches([{
      ...flipped,
      score: {
        ...flipped.score, winnerId: winner, setsWonByPair1: 0, setsWonByPair2: 1, totalPointsPair1: 10, totalPointsPair2: 21,
        sets: [{ pair1Points: 10, pair2Points: 21, isComplete: true, winnerId: winner }],
      },
    }]);
    renderGroups();
    expect(screen.getAllByText(/Tied – decide manually/).length).toBe(3);
    const alert = screen.getByTestId('cut-line-tie-warning');
    expect(alert.textContent).toContain('Group A');
    expect(alert.textContent).toContain('main knockout cut line');
  });
});
