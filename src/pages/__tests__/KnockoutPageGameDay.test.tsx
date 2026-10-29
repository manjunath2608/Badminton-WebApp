import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useCourtStore } from '../../stores/courtStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { KnockoutPage } from '../KnockoutPage';
import type { Court, Match } from '../../types';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';

// 2 groups x top 2 -> 4-team bracket: two semi-finals, a final and a 3rd-place match.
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

function semifinals(): Match[] {
  const slots = useTournamentStore.getState().tournaments[TID].knockoutBracket!.slots
    .filter((slot) => slot.stage === 'semifinal')
    .sort((a, b) => a.position - b.position);
  return slots.map((slot) => useMatchStore.getState().matches[slot.matchId!]);
}

function knockoutMatch(stage: Match['stage']): Match {
  const slot = useTournamentStore.getState().tournaments[TID].knockoutBracket!.slots.find((s) => s.stage === stage)!;
  return useMatchStore.getState().matches[slot.matchId!];
}

/** Scores the first open "Enter Score" card: team 1 wins 21-10. */
function scoreFirstOpenMatch() {
  fireEvent.click(screen.getAllByRole('button', { name: /enter score/i })[0]);
  const [p1, p2] = screen.getAllByLabelText(/Set 1 points/);
  fireEvent.change(p1, { target: { value: '21' } });
  fireEvent.change(p2, { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: /save score/i }));
}

function court(id: string, overrides: Partial<Court> = {}): Court {
  return { id, tournamentId: TID, name: id, status: 'available', matchesPlayed: 0, ...overrides };
}

describe('KnockoutPage game-day fixes', () => {
  afterEach(() => { cleanup(); resetPlateWorld(); });

  it('names the real first round before generating (4 qualifiers -> semi-finals, not quarter-finals)', () => {
    seedPlateWorld({});
    renderKnockout();
    expect(screen.getByText(/will advance to the semi-finals\./)).toBeTruthy();
    expect(screen.queryByText(/quarter-finals/)).toBeNull();
  });

  it('saves a result when the match record lagged behind the bracket slot (no false "changed elsewhere")', async () => {
    seedPlateWorld({});
    renderKnockout();
    await generate();
    const sf1 = semifinals()[0];
    // The slot holds the teams but the match write was lost (e.g. denied): empty pair ids on the record.
    act(() => { useMatchStore.getState().addMatches([{ ...sf1, pair1Id: '', pair2Id: '' }]); });

    scoreFirstOpenMatch();

    const saved = useMatchStore.getState().matches[sf1.id];
    expect(saved.status).toBe('completed');
    expect(saved.pair1Id).toBe(sf1.pair1Id);
    expect(saved.score.winnerId).toBe(sf1.pair1Id);
    expect(screen.queryByText(/changed after the command was prepared/)).toBeNull();
    expect(knockoutMatch('final').pair1Id).toBe(sf1.pair1Id);
  });

  it('puts the match back to scheduled when the score entry is cancelled with nothing entered', async () => {
    seedPlateWorld({});
    useCourtStore.setState({ courts: { c1: court('c1') } });
    renderKnockout();
    await generate();
    const sf1 = semifinals()[0];
    act(() => { useMatchStore.getState().addMatches([{ ...sf1, courtId: 'c1' }]); });

    fireEvent.click(screen.getAllByRole('button', { name: /enter score/i })[0]);
    expect(useMatchStore.getState().matches[sf1.id].status).toBe('in_progress');
    expect(useCourtStore.getState().courts.c1.currentMatchId).toBe(sf1.id);

    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    const back = useMatchStore.getState().matches[sf1.id];
    expect(back.status).toBe('scheduled');
    expect(back.startedAt).toBeUndefined();
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'available', currentMatchId: undefined });
  });

  it('"Not started — put back" asks first, then puts a live match back', async () => {
    seedPlateWorld({});
    renderKnockout();
    await generate();
    const sf1 = semifinals()[0];
    act(() => { useMatchStore.getState().startMatch(sf1.id); });

    fireEvent.click(screen.getAllByRole('button', { name: /continue scoring/i })[0]);
    fireEvent.click(screen.getByTestId('put-back-match'));
    expect(useMatchStore.getState().matches[sf1.id].status).toBe('in_progress');
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));
    expect(useMatchStore.getState().matches[sf1.id].status).toBe('scheduled');
  });

  it('Reset Live Match frees the court the match holds and leaves a court another match holds', async () => {
    seedPlateWorld({});
    renderKnockout();
    await generate();
    const sf1 = semifinals()[0];
    act(() => {
      useCourtStore.setState({ courts: { c1: court('c1'), c2: court('c2', { status: 'in_use', currentMatchId: 'group-live' }) } });
      useMatchStore.getState().addMatches([{ ...sf1, courtId: 'c1' }]);
      useMatchStore.getState().startMatch(sf1.id);
    });
    expect(useCourtStore.getState().courts.c1.currentMatchId).toBe(sf1.id);

    fireEvent.click(screen.getAllByRole('button', { name: /reset live match/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: /^continue$/i }));

    expect(useMatchStore.getState().matches[sf1.id].status).toBe('scheduled');
    expect(useCourtStore.getState().courts.c1).toMatchObject({ status: 'available', currentMatchId: undefined });
    expect(useCourtStore.getState().courts.c2).toMatchObject({ status: 'in_use', currentMatchId: 'group-live' });
  });

  it('shows a forfeited match as a result with Correct Path, not "Enter Score"', async () => {
    seedPlateWorld({});
    renderKnockout();
    await generate();
    const sf1 = semifinals()[0];
    expect(screen.getAllByRole('button', { name: /enter score/i })).toHaveLength(2);
    act(() => { useMatchStore.getState().forfeitMatch(sf1.id, sf1.pair1Id, 1, 21); });

    expect(screen.getAllByRole('button', { name: /enter score/i })).toHaveLength(1);
    expect(screen.getByText('Walkover')).toBeTruthy();
    const board = screen.getByTestId('bracket-board-main');
    expect(within(board).getAllByRole('button', { name: /correct path/i })).toHaveLength(1);
    expect(within(board).queryByRole('button', { name: /edit score/i })).toBeNull();
    expect(board.textContent).toContain('1/4 matches complete');
  });

  it('walks the winner through when it meets a team that withdrew while waiting for a TBD opponent', async () => {
    seedPlateWorld({});
    renderKnockout();
    await generate();
    const [sf1, sf2] = semifinals();

    scoreFirstOpenMatch();
    // The SF1 winner withdraws while the final opponent is still TBD (the wizard skips that match).
    act(() => { usePairStore.getState().updatePair(sf1.pair1Id, { withdrawnAt: '2026-10-31T12:00:00.000Z' }); });

    scoreFirstOpenMatch();

    const final = knockoutMatch('final');
    expect(final).toMatchObject({ status: 'forfeit', pair1Id: sf1.pair1Id, pair2Id: sf2.pair1Id });
    expect(final.score.winnerId).toBe(sf2.pair1Id);
    expect(useTournamentStore.getState().tournaments[TID].knockoutBracket!.slots.find((s) => s.stage === 'final')?.winnerId).toBe(sf2.pair1Id);
    // The 3rd-place match (both teams still in) is left to be played.
    expect(knockoutMatch('third_place').status).toBe('scheduled');
  });
});
