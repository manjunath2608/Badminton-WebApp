import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useMatchStore } from '../../stores/matchStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { KnockoutPage } from '../KnockoutPage';
import { getTournamentPlacementSummary } from '../../utils/tournamentPlacements';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';

// The live Men's / Mixed knockout settings: best of 3, no deuce, plate on, plate winner takes 3rd.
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

const knockoutMatches = () => Object.values(useMatchStore.getState().matches).filter((m) => m.stage !== 'group');
const names = () => new Map(Array.from({ length: 8 }, (_, i) => [`${'AB'[Math.floor(i / 4)]}${(i % 4) + 1}`, `Team ${'AB'[Math.floor(i / 4)]}${(i % 4) + 1}`]));

describe('Knockout best of 3 with the live settings', () => {
  afterEach(() => { cleanup(); resetPlateWorld(); });

  it('a 2-0 win with the third set left empty finishes the match and advances the winner', async () => {
    seedPlateWorld(LIVE);
    renderKnockout();
    await generate();

    enter([[21, 10], [21, 15]]); // third set left empty
    const done = knockoutMatches().filter((m) => m.status === 'completed');
    expect(done).toHaveLength(1);
    expect(done[0].score.setsWonByPair1).toBe(2);
    expect(done[0].score.setsWonByPair2).toBe(0);
    expect(done[0].score.sets).toHaveLength(2);
    expect(done[0].score.isComplete).toBe(true);
    const winnerId = done[0].score.winnerId!;
    const bracket = useTournamentStore.getState().tournaments[TID].knockoutBracket!;
    expect(bracket.slots.find((s) => s.stage === 'final')!.pair1Id === winnerId || bracket.slots.find((s) => s.stage === 'final')!.pair2Id === winnerId).toBe(true);
    expect(bracket.slots.find((s) => s.matchId === done[0].id)!.winnerId).toBe(winnerId);
  });

  it('plays main bracket and plate through (2-0 with empty third set, 2-1) to a complete event and podium', async () => {
    seedPlateWorld(LIVE);
    renderKnockout();
    await generate();

    // Main: SF1 2-0 (third set empty), SF2 2-1, final 2-0 (third set empty).
    enter([[21, 10], [21, 15]]);
    enter([[21, 15], [15, 21], [21, 19]]);
    expect(knockoutMatches().filter((m) => m.status === 'completed' && m.bracket !== 'plate')).toHaveLength(2);
    enter([[21, 12], [21, 14]]);
    expect(useTournamentStore.getState().tournaments[TID].status).not.toBe('completed'); // plate still running

    fireEvent.click(screen.getByRole('tab', { name: /silver|plate/i }));
    enter([[21, 10], [21, 15]]);
    enter([[21, 15], [15, 21], [21, 19]]);
    enter([[21, 12], [21, 14]]);

    const state = useTournamentStore.getState().tournaments[TID];
    expect(state.status).toBe('completed');
    const summary = getTournamentPlacementSummary(state, Object.values(useMatchStore.getState().matches), names());
    expect(summary.complete).toBe(true);
    expect(summary.placements.map((p) => p.place)).toEqual([1, 2, 3]);
    // Third place is the plate winner.
    expect(summary.placements[2].pairId).toBe(summary.plate!.winner!.pairId);
    // Every bracket slot of a finished match carries its winner.
    const matches = useMatchStore.getState().matches;
    [state.knockoutBracket!, state.plateBracket!].forEach((b) => b.slots.forEach((slot) => {
      if (matches[slot.matchId!]?.status === 'completed') expect(slot.winnerId).toBe(matches[slot.matchId!].score.winnerId);
    }));
  });

  it('Reset Finals clears both brackets and a stale local copy does not bring them back', async () => {
    seedPlateWorld(LIVE);
    const view = renderKnockout();
    await generate();
    enter([[21, 10], [21, 15]]);
    const staleLocal = localStorage.getItem(`badminton-bracket-${TID}`);
    expect(staleLocal).toBeTruthy();

    // Another device resets: tournament brackets and knockout matches are gone, our local mirror is not.
    act(() => {
      useMatchStore.getState().deleteMatchesByIds(knockoutMatches().map((m) => m.id));
      useTournamentStore.getState().updateTournament(TID, { knockoutBracket: undefined, plateBracket: undefined });
    });
    view.unmount();
    localStorage.setItem(`badminton-bracket-${TID}`, staleLocal!);
    renderKnockout();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(useTournamentStore.getState().tournaments[TID].knockoutBracket).toBeUndefined();
    expect(screen.getByRole('button', { name: /generate bracket/i })).toBeTruthy();
    expect(localStorage.getItem(`badminton-bracket-${TID}`)).toBeNull();
  });
});
