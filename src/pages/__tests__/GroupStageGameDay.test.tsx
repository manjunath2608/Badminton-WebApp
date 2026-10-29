import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { useMatchStore } from '../../stores/matchStore';
import { GroupStagePage } from '../GroupStagePage';
import type { Match } from '../../types';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';

function renderGroups() {
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/groups`]}>
      <Routes><Route path="/tournament/:id/groups" element={<GroupStagePage />} /></Routes>
    </MemoryRouter>
  );
}

const unplayed = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };

/** Puts seeded (completed) group matches back to the given status with no score. */
function setStatus(status: Match['status'], ...ids: string[]) {
  const matches = useMatchStore.getState().matches;
  useMatchStore.getState().addMatches(ids.map((id) => {
    const next: Match = { ...matches[id], status, score: unplayed };
    delete next.completedAt;
    return next;
  }));
}

describe('GroupStagePage game-day fixes', () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  afterEach(() => { cleanup(); resetPlateWorld(); });

  it('shows no qualification badges before any match is played', () => {
    seedPlateWorld({});
    setStatus('scheduled', ...Object.keys(useMatchStore.getState().matches));
    renderGroups();
    expect(screen.queryByText('Qualified (main)')).toBeNull();
    expect(screen.queryByText('Eliminated')).toBeNull();
  });

  it('shows badges only for groups whose matches are all played', () => {
    seedPlateWorld({});
    setStatus('scheduled', 'm-A1-A2');
    renderGroups();
    // Group B is played out; group A still has a match to play.
    expect(screen.getAllByText('Qualified (main)')).toHaveLength(2);
    expect(screen.getAllByText('Eliminated')).toHaveLength(2);
    expect(screen.queryByRole('row', { name: /Team A1.*Qualified/ })).toBeNull();
    expect(screen.getByRole('row', { name: /Team B1.*Qualified \(main\)/ })).toBeTruthy();
  });

  it('Save & Next opens the next scheduled match of the same group only', async () => {
    seedPlateWorld({});
    setStatus('scheduled', 'm-A1-A2', 'm-A3-A4', 'm-B3-B4');
    setStatus('in_progress', 'm-B1-B2');
    renderGroups();

    fireEvent.click(screen.getByRole('button', { name: 'Score Team A1 vs Team A2' }));
    const [p1, p2] = screen.getAllByLabelText(/Set 1 points/);
    fireEvent.change(p1, { target: { value: '21' } });
    fireEvent.change(p2, { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save & Next' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });

    const matches = useMatchStore.getState().matches;
    expect(matches['m-A1-A2'].status).toBe('completed');
    expect(matches['m-A3-A4'].status).toBe('in_progress');
    expect(screen.getByLabelText('Team A3 Set 1 points')).toBeTruthy();
    // The live match of another group (scored elsewhere) and that group's queue are untouched.
    expect(matches['m-B1-B2'].status).toBe('in_progress');
    expect(matches['m-B3-B4'].status).toBe('scheduled');
  });

  it('offers no Save & Next when only other groups (or a live match) are left', () => {
    seedPlateWorld({});
    // Group A: the other open match is live (scored on another device); group B still has a match queued.
    setStatus('in_progress', 'm-A1-A2', 'm-A3-A4');
    setStatus('scheduled', 'm-B3-B4');
    renderGroups();
    fireEvent.click(screen.getByRole('button', { name: 'Continue scoring Team A1 vs Team A2' }));
    expect(screen.getByRole('button', { name: /^save score$/i })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save & Next' })).toBeNull();
  });

  it('Score then Cancel with nothing entered leaves the match not started', () => {
    seedPlateWorld({});
    setStatus('scheduled', 'm-A1-A2');
    renderGroups();
    fireEvent.click(screen.getByRole('button', { name: 'Score Team A1 vs Team A2' }));
    expect(useMatchStore.getState().matches['m-A1-A2'].status).toBe('in_progress');
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    expect(useMatchStore.getState().matches['m-A1-A2'].status).toBe('scheduled');
    expect(useMatchStore.getState().matches['m-A1-A2'].startedAt).toBeUndefined();
  });
});
