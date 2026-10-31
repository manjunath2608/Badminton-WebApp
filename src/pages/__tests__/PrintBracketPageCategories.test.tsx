import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';
import { PrintBracketPage } from '../PrintBracketPage';

const settings: Tournament['settings'] = { pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 0, knockoutFormat: 'bracket' };
const base = { date: '2026-10-31', venue: 'Hall', numberOfCourts: 3, status: 'group_stage' as const, format: 'pool_to_bracket' as const, settings, createdAt: '', updatedAt: '' };

describe('Print from an event with categories', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    useGroupStore.setState({ groups: {} });
    useMatchStore.setState({ matches: {} });
    usePairStore.setState({ pairs: {} });
  });

  it('prints every category, not the empty event', () => {
    useTournamentStore.setState({
      tournaments: {
        ev: { ...base, id: 'ev', name: 'Autumn', tournyStyleEnabled: true, childTournamentIds: ['md', 'xd'] },
        md: { ...base, id: 'md', name: "Autumn — Men's Doubles", parentTournamentId: 'ev', categoryLabel: "Men's Doubles" },
        xd: { ...base, id: 'xd', name: 'Autumn — Mixed Doubles', parentTournamentId: 'ev', categoryLabel: 'Mixed Doubles' },
      },
      activeTournamentId: 'ev',
    });
    useGroupStore.setState({
      groups: {
        g1: { id: 'g1', tournamentId: 'md', name: 'A', pairIds: [], matchIds: [] },
        g2: { id: 'g2', tournamentId: 'xd', name: 'B', pairIds: [], matchIds: [] },
      },
    } as never);
    render(
      <MemoryRouter initialEntries={['/tournament/ev/print']}>
        <Routes><Route path="/tournament/:id/print" element={<PrintBracketPage />} /></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: /Men's Doubles/ })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: /Mixed Doubles/ })).toBeTruthy();
    expect(screen.getAllByText('Group A').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Group B').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /Print/ })).toHaveLength(1);
  });

  it('lists a withdrawn team below the real teams, tagged and without a rank, and prints walkovers as such', () => {
    const player = (id: string) => ({ id, name: id });
    const pair = (id: string, extra: object = {}) => ({ id, teamName: `Team ${id}`, tournamentId: 'solo', isActive: true, createdAt: '', player1: player(`${id}1`), player2: player(`${id}2`), ...extra });
    const score = (winnerId: string, forfeit = false) => ({ sets: forfeit ? [] : [{ pair1Points: 15, pair2Points: 5, isComplete: true, winnerId }], setsWonByPair1: 1, setsWonByPair2: 0, totalPointsPair1: 15, totalPointsPair2: 5, isComplete: true, winnerId });
    useTournamentStore.setState({ tournaments: { solo: { ...base, id: 'solo', name: 'Solo Cup' } }, activeTournamentId: 'solo' });
    usePairStore.setState({ pairs: { a: pair('a'), b: pair('b'), w: pair('w', { withdrawn: true }) } } as never);
    useGroupStore.setState({ groups: { g: { id: 'g', tournamentId: 'solo', name: 'A', pairIds: ['w', 'a', 'b'], matchIds: ['m1', 'm2'] } } } as never);
    useMatchStore.setState({ matches: {
      m1: { id: 'm1', tournamentId: 'solo', groupId: 'g', stage: 'group', round: 1, pair1Id: 'a', pair2Id: 'b', status: 'completed', createdAt: '', score: score('a') },
      m2: { id: 'm2', tournamentId: 'solo', groupId: 'g', stage: 'group', round: 2, pair1Id: 'a', pair2Id: 'w', status: 'forfeit', createdAt: '', score: score('a', true) },
    } } as never);
    render(
      <MemoryRouter initialEntries={['/tournament/solo/print']}>
        <Routes><Route path="/tournament/:id/print" element={<PrintBracketPage />} /></Routes>
      </MemoryRouter>,
    );
    const rows = screen.getAllByRole('row').map((row) => row.textContent || '');
    const withdrawnRow = rows.find((text) => text.includes('Team w')) as string;
    expect(withdrawnRow.startsWith('–')).toBe(true);
    expect(withdrawnRow).toContain('Withdrawn');
    expect(rows.findIndex((text) => text.includes('Team w'))).toBeGreaterThan(rows.findIndex((text) => text.includes('Team b')));
    expect(screen.getByText('Walkover')).toBeTruthy();
  });
});
