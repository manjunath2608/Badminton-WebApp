import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { useCourtStore } from '../../stores/courtStore';
import { useMatchStore } from '../../stores/matchStore';
import { useScoreHistoryStore } from '../../stores/scoreHistoryStore';
import { useToastStore } from '../../stores/toastStore';
import { ScoreHistoryPage } from '../ScoreHistoryPage';
import type { Match } from '../../types';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';

function renderHistory() {
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/history`]}>
      <Routes><Route path="/tournament/:id/history" element={<ScoreHistoryPage />} /></Routes>
    </MemoryRouter>
  );
}

const unplayed = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };

describe('ScoreHistoryPage undo', () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  afterEach(() => { cleanup(); resetPlateWorld(); useScoreHistoryStore.setState({ events: {} }); });

  it('asks first, and undoing a start puts the match back and frees its court', () => {
    seedPlateWorld({});
    const m = useMatchStore.getState().matches['m-A1-A2'];
    act(() => {
      useCourtStore.setState({ courts: { c1: { id: 'c1', tournamentId: TID, name: 'Court 1', status: 'available', matchesPlayed: 0 } } });
      useMatchStore.getState().addMatches([{ ...m, status: 'scheduled', score: unplayed, courtId: 'c1' } as Match]);
      useMatchStore.getState().startMatch(m.id);
    });
    expect(useCourtStore.getState().courts.c1.currentMatchId).toBe(m.id);
    renderHistory();

    fireEvent.click(screen.getByRole('button', { name: /undo/i }));
    // Nothing happens until the confirmation is accepted.
    expect(useMatchStore.getState().matches[m.id].status).toBe('in_progress');
    expect(screen.getByText('Undo this change?')).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: /^undo$/i });
    fireEvent.click(buttons[buttons.length - 1]);

    expect(useMatchStore.getState().matches[m.id].status).toBe('scheduled');
    expect(useMatchStore.getState().matches[m.id].startedAt).toBeUndefined();
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'available', currentMatchId: undefined });
  });

  it('refuses to undo an entry that is no longer the match\'s latest state', () => {
    seedPlateWorld({});
    const m = useMatchStore.getState().matches['m-A1-A2'];
    act(() => {
      useMatchStore.getState().addMatches([{ ...m, status: 'scheduled', score: unplayed } as Match]);
      useMatchStore.getState().startMatch(m.id);
      useMatchStore.getState().completeMatch(m.id, m.score);
    });
    renderHistory();
    // Two entries: start (older) and completion (latest). Undo the older one.
    const startRowUndo = screen.getAllByRole('button', { name: /undo/i });
    const startEvent = Object.values(useScoreHistoryStore.getState().events).find((e) => e.type === 'match_start')!;
    const index = useScoreHistoryStore.getState().getEventsByTournament(TID).findIndex((e) => e.id === startEvent.id);
    fireEvent.click(startRowUndo[index]);
    expect(useMatchStore.getState().matches[m.id].status).toBe('completed');
    expect(useToastStore.getState().toasts.some((t) => /changed after this entry/.test(t.message))).toBe(true);
  });
});
