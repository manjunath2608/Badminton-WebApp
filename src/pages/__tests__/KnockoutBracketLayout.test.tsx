import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useTournamentStore } from '../../stores/tournamentStore';
import { KnockoutPage } from '../KnockoutPage';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';

const LIVE = { plateEnabled: true, plateMaxRank: 4, plateWinnerTakesThird: true, pointsPerSet: 21, numberOfSets: 3, deuceRule: 'no_deuce' };

function renderKnockout() {
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/knockout`]}>
      <Routes><Route path="/tournament/:id/knockout" element={<KnockoutPage />} /></Routes>
    </MemoryRouter>
  );
}

async function generate() {
  fireEvent.click(screen.getByRole('button', { name: /generate bracket/i }));
  fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));
  await act(async () => { await new Promise((r) => setTimeout(r, 120)); });
}

function enter(sets: Array<[number, number]>) {
  fireEvent.click(screen.getAllByRole('button', { name: /enter score/i })[0]);
  sets.forEach(([a, b], idx) => {
    const [p1, p2] = screen.getAllByLabelText(new RegExp(`Set ${idx + 1} points`));
    fireEvent.change(p1, { target: { value: String(a) } });
    fireEvent.change(p2, { target: { value: String(b) } });
  });
  fireEvent.click(screen.getByRole('button', { name: /save score/i }));
}

describe('Knockout bracket board', () => {
  afterEach(() => { cleanup(); resetPlateWorld(); });

  it('lays the rounds out on one grid: later rounds span the rows of the matches that feed them, with connectors', async () => {
    seedPlateWorld(LIVE);
    renderKnockout();
    await generate();

    const board = screen.getByTestId('bracket-board-main');
    const grid = board.querySelector('.inline-grid') as HTMLElement;
    const bracket = useTournamentStore.getState().tournaments[TID].knockoutBracket!;
    const firstStage = bracket.slots[0].stage;
    const firstRound = bracket.slots.filter((s) => s.stage === firstStage).length;
    expect(grid.style.gridTemplateRows).toBe(`auto repeat(${firstRound}, 1fr)`);

    // Every non-final card has a stub going to the next round; every later-round card has one coming in.
    const cells = Array.from(grid.children).filter((el) => el.className.includes('items-center')) as HTMLElement[];
    expect(cells.length).toBe(bracket.slots.filter((s) => s.stage !== 'third_place').length);
    const rows = cells.map((c) => c.style.gridRow);
    expect(rows.some((r) => /span 2$/.test(r))).toBe(true); // the second round spans two rows
    expect(grid.querySelectorAll('[class*="right-full"]').length).toBeGreaterThan(0);
    expect(grid.querySelectorAll('[class*="left-full"]').length).toBeGreaterThan(0);
  });

  it('a slot that lost a team still offers Enter Score from the match record', async () => {
    seedPlateWorld(LIVE);
    renderKnockout();
    await generate();

    // Play both semi-finals so the final is ready.
    enter([[21, 10], [21, 15]]);
    enter([[21, 15], [15, 21], [21, 19]]);
    const final = useTournamentStore.getState().tournaments[TID].knockoutBracket!.slots.find((s) => s.stage === 'final')!;
    expect(final.pair1Id && final.pair2Id).toBeTruthy();

    // An older copy overwrote the bracket: the final slot lost its first team (the match record keeps both).
    act(() => {
      const t = useTournamentStore.getState().tournaments[TID];
      useTournamentStore.getState().updateTournament(TID, {
        knockoutBracket: {
          ...t.knockoutBracket!,
          slots: t.knockoutBracket!.slots.map((s) => (s.stage === 'final' ? { ...s, pair1Id: undefined } : s)),
        },
      });
    });
    const board = screen.getByTestId('bracket-board-main');
    expect(within(board).getAllByRole('button', { name: /enter score/i }).length).toBeGreaterThan(0);
  });
});
