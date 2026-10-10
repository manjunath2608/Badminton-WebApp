import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useMatchStore } from '../../stores/matchStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { KnockoutPage } from '../KnockoutPage';
import { advanceMatchWinner, getBracketMatches } from '../../utils/plateBracket';
import type { Match } from '../../types';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';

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

describe('KnockoutPage with a plate bracket', () => {
  afterEach(() => { cleanup(); resetPlateWorld(); });

  it('previews main vs plate teams before generating', () => {
    seedPlateWorld();
    renderKnockout();
    const preview = screen.getByTestId('plate-preview');
    expect(preview.textContent).toContain('Main bracket (4)');
    expect(preview.textContent).toContain('Silver (4)');
    expect(preview.textContent).toContain('Team A1');
    expect(preview.textContent).toContain('Team B3');
    expect(preview.textContent).toMatch(/kept apart in the first Silver round/);
  });

  it('does not show the plate preview when the plate is disabled', () => {
    seedPlateWorld({});
    renderKnockout();
    expect(screen.queryByTestId('plate-preview')).toBeNull();
  });

  it('generates both brackets, persists them independently and switches between them', async () => {
    seedPlateWorld();
    renderKnockout();
    await generate();

    const t = useTournamentStore.getState().tournaments[TID];
    expect(t.knockoutBracket?.slots.length).toBeGreaterThan(0);
    expect(t.plateBracket?.slots.length).toBeGreaterThan(0);
    const matches = Object.values(useMatchStore.getState().matches).filter((m) => m.stage !== 'group');
    expect(matches.some((m) => m.bracket === 'plate')).toBe(true);
    expect(matches.some((m) => m.bracket !== 'plate')).toBe(true);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Main bracket', 'Silver']);
    expect(screen.getByTestId('bracket-board-main')).toBeTruthy();
    expect(screen.queryByTestId('bracket-board-plate')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Silver' }));
    expect(screen.getByTestId('bracket-board-plate')).toBeTruthy();
    expect(screen.queryByTestId('bracket-board-main')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Silver' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('bracket-board-plate').textContent).toContain('Team A3');
  });

  it('shows no tabs when the plate is off', async () => {
    seedPlateWorld({});
    renderKnockout();
    await generate();
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
    expect(useTournamentStore.getState().tournaments[TID].plateBracket).toBeUndefined();
    expect(screen.getByTestId('bracket-board-main')).toBeTruthy();
  });

  it('scoring a plate match advances only the plate bracket', async () => {
    seedPlateWorld();
    renderKnockout();
    await generate();
    const before = useTournamentStore.getState().tournaments[TID];
    const mainBefore = JSON.stringify(before.knockoutBracket);
    const plateBefore = JSON.stringify(before.plateBracket);

    fireEvent.click(screen.getByRole('tab', { name: 'Silver' }));
    fireEvent.click(screen.getAllByRole('button', { name: /enter score/i })[0]);
    const [p1, p2] = screen.getAllByLabelText(/Set 1 points/);
    fireEvent.change(p1, { target: { value: '21' } });
    fireEvent.change(p2, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: /save score/i }));

    const after = useTournamentStore.getState().tournaments[TID];
    expect(JSON.stringify(after.knockoutBracket)).toBe(mainBefore);
    expect(JSON.stringify(after.plateBracket)).not.toBe(plateBefore);
    const matches = Object.values(useMatchStore.getState().matches).filter((m) => m.stage !== 'group');
    const completed = matches.filter((m) => m.status === 'completed');
    expect(completed).toHaveLength(1);
    expect(completed[0].bracket).toBe('plate');
    // The winner moved on inside the plate bracket only.
    const winnerId = completed[0].score.winnerId!;
    expect(after.plateBracket!.slots.some((slot) => slot.pair1Id === winnerId || slot.pair2Id === winnerId)).toBe(true);
    expect(after.knockoutBracket!.slots.some((slot) => slot.pair1Id === winnerId || slot.pair2Id === winnerId)).toBe(false);
  });

  it('shows the main podium and the plate winner/runner-up/third with the label once both brackets finish', async () => {
    seedPlateWorld();
    const view = renderKnockout();
    await generate();

    // Play every knockout match (first-listed team wins) through the same bracket-isolated engine.
    for (let guard = 0; guard < 40; guard++) {
      const t = useTournamentStore.getState().tournaments[TID];
      const all = Object.values(useMatchStore.getState().matches);
      const brackets = [t.knockoutBracket, t.plateBracket];
      const next = brackets
        .flatMap((b) => getBracketMatches(b, all))
        .find((m) => m.status !== 'completed' && m.pair1Id && m.pair2Id);
      if (!next) break;
      const done: Match = {
        ...next, status: 'completed',
        score: { sets: [], setsWonByPair1: 1, setsWonByPair2: 0, totalPointsPair1: 21, totalPointsPair2: 10, isComplete: true, winnerId: next.pair1Id },
      };
      const routed = advanceMatchWinner(t, next.id, next.pair1Id, next.pair2Id, getBracketMatches(
        findOwner(t, next.id), all
      ).map((m) => (m.id === next.id ? done : m)))!;
      useMatchStore.getState().addMatches([done, ...routed.matches.filter((m) => m.id !== next.id)]);
      useTournamentStore.getState().updateTournament(TID, {
        ...(routed.knockoutBracket ? { knockoutBracket: routed.knockoutBracket } : {}),
        ...(routed.plateBracket ? { plateBracket: routed.plateBracket } : {}),
      });
    }

    view.unmount();
    renderKnockout();
    const podium = await screen.findByTestId('podium-card');
    expect(podium.textContent).toContain('Tournament Complete');
    const plate = screen.getByTestId('plate-podium');
    expect(plate.textContent).toContain('Silver winner');
    expect(plate.textContent).toContain('Silver runner-up');
    expect(plate.textContent).toContain('Silver third');
    expect(plate.textContent).toContain('Team A3');
  });
});

function findOwner(t: ReturnType<typeof useTournamentStore.getState>['tournaments'][string], matchId: string) {
  return t.plateBracket?.slots.some((s) => s.matchId === matchId) ? t.plateBracket : t.knockoutBracket;
}
