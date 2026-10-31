import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { act } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useGroupStore } from '../../stores/groupStore';
import { useCourtStore } from '../../stores/courtStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { GroupStagePage } from '../GroupStagePage';
import { resetPlateWorld, seedPlateWorld, TID } from './plateTestWorld';
import type { Match } from '../../types';

function renderGroups() {
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/groups`]}>
      <Routes><Route path="/tournament/:id/groups" element={<GroupStagePage />} /></Routes>
    </MemoryRouter>
  );
}

const walkover = (m: Match, winnerId: string): Match => {
  const p1 = winnerId === m.pair1Id;
  return {
    ...m,
    status: 'forfeit',
    score: {
      sets: [{ pair1Points: p1 ? 21 : 0, pair2Points: p1 ? 0 : 21, isComplete: true, winnerId }],
      setsWonByPair1: p1 ? 1 : 0, setsWonByPair2: p1 ? 0 : 1,
      totalPointsPair1: p1 ? 21 : 0, totalPointsPair2: p1 ? 0 : 21, winnerId, isComplete: true,
    },
  };
};

/** plate world (2 groups x 4, lower number wins); A4 withdrew before play, so all of A4's matches are walkovers. */
function seedWithdrawn(ks: Record<string, unknown> = {}) {
  seedPlateWorld(ks);
  const store = useMatchStore.getState();
  const forfeits = Object.values(store.matches)
    .filter((m) => m.pair1Id === 'A4' || m.pair2Id === 'A4')
    .map((m) => walkover(m, m.pair1Id === 'A4' ? m.pair2Id : m.pair1Id));
  store.addMatches(forfeits);
  usePairStore.getState().updatePair('A4', { withdrawnAt: '2026-10-31T08:00:00.000Z' });
}

describe('GroupStagePage with a withdrawn team', () => {
  beforeAll(() => {
    globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  });
  afterEach(() => { cleanup(); resetPlateWorld(); });

  it('keeps the withdrawn team listed below the real teams, marked Withdrawn, never qualified or eliminated', () => {
    seedWithdrawn({ plateEnabled: true, plateLabel: 'Silver', plateMaxRank: 4 });
    renderGroups();
    const row = screen.getByRole('row', { name: /Team A4/ });
    expect(within(row).getByText('Withdrawn')).toBeTruthy();
    expect(row.className).not.toContain('emerald');
    expect(within(row).queryByText('Eliminated')).toBeNull();
    // A1-A3 are real teams: top 2 main, A3 lower tier; group B is untouched (4 teams: 2 main, B3/B4 lower tier)
    expect(screen.getAllByText('Qualified (main)')).toHaveLength(4);
    expect(screen.getAllByText('Silver bracket')).toHaveLength(3);
    expect(screen.getAllByText('Withdrawn')).toHaveLength(1);
    expect(screen.queryByText('Eliminated')).toBeNull();
  });

  it('counts walkovers as played matches in the group card', () => {
    seedWithdrawn();
    renderGroups();
    expect(screen.getAllByText('6/6 matches')).toHaveLength(2);
  });

  it('shows a walkover as done, without a Score button, in the group match list', () => {
    seedWithdrawn();
    renderGroups();
    fireEvent.click(screen.getByRole('button', { name: 'Group A' }));
    expect(screen.getAllByText('Walkover')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /^Score\b/ })).toBeNull();
    expect(screen.queryByText('Pending')).toBeNull();
  });

  it('does not flag a cut-line tie that only exists because the withdrawn team was ranked', () => {
    seedWithdrawn({ plateEnabled: true });
    renderGroups();
    expect(screen.queryByTestId('cut-line-tie-warning')).toBeNull();
    expect(screen.queryByText(/Tied/)).toBeNull();
  });

  it('standings follow a score saved while the page is open (no stale cache)', () => {
    seedWithdrawn();
    renderGroups();
    const rowOf = (name: RegExp) => screen.getByRole('row', { name });
    expect(rowOf(/Team A1/).getAttribute('aria-label')).toMatch(/^1 Team A1/);
    // flip A1-A2 so A2 now leads group A
    const m = useMatchStore.getState().matches['m-A1-A2'];
    act(() => {
      useMatchStore.getState().addMatches([{
        ...m,
        score: { ...m.score, winnerId: 'A2', setsWonByPair1: 0, setsWonByPair2: 1, totalPointsPair1: 10, totalPointsPair2: 21,
          sets: [{ pair1Points: 10, pair2Points: 21, isComplete: true, winnerId: 'A2' }] },
      }]);
    });
    expect(rowOf(/Team A2/).getAttribute('aria-label')).toMatch(/^1 Team A2/);
  });
  it('highlights the qualifying rows only once the group is played out', () => {
    seedWithdrawn();
    const m = useMatchStore.getState().matches['m-B1-B2'];
    useMatchStore.getState().addMatches([{ ...m, status: 'scheduled', score: { ...m.score, isComplete: false, winnerId: undefined, setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, sets: [] } }]);
    renderGroups();
    expect(screen.getByRole('row', { name: /Team A1/ }).className).toContain('emerald');
    expect(screen.getByRole('row', { name: /Team A3/ }).className).not.toContain('emerald');
    // group B still has a match to play: provisional table, nobody green yet
    expect(screen.getByRole('row', { name: /Team B1/ }).className).not.toContain('emerald');
    expect(screen.getByRole('row', { name: /Team B2/ }).className).not.toContain('emerald');
  });
  it('auto-generates one group per court in court-number order (Court 2 before Court 10)', () => {
    seedPlateWorld({});
    // blank the draw: same 8 teams, no groups/matches yet, 10 courts named like a real venue
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    usePairStore.setState({ pairs: Object.fromEntries(Object.entries(usePairStore.getState().pairs).map(([id, p]) => [id, { ...p, tournamentId: TID }])) });
    useCourtStore.setState({
      courts: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`c${i + 1}`, { id: `c${i + 1}`, tournamentId: TID, name: `Court ${i + 1}`, status: 'available', matchesPlayed: 0 }])),
    } as never);
    renderGroups();
    fireEvent.click(screen.getByRole('button', { name: /Auto Generate Groups/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    const groups = useGroupStore.getState().getGroupsByTournament(TID);
    expect(groups.map((g) => g.name)).toEqual(['A', 'B']);
    expect(groups.map((g) => g.courtId)).toEqual(['c1', 'c2']);
    expect(useMatchStore.getState().getMatchesByGroup(groups[1].id).every((m) => m.courtId === 'c2')).toBe(true);
  });
  it('a pure round-robin event keeps highlighting the leaders (it has no qualification step)', () => {
    seedPlateWorld({});
    useTournamentStore.setState({ tournaments: { [TID]: { ...useTournamentStore.getState().tournaments[TID], format: 'round_robin' } } });
    renderGroups();
    expect(screen.getByRole('row', { name: /Team A1/ }).className).toContain('emerald');
    expect(screen.queryByText('Qualified (main)')).toBeNull();
  });
});
