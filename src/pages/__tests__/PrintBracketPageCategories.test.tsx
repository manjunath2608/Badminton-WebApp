import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useGroupStore } from '../../stores/groupStore';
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
});
