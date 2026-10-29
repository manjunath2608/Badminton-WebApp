import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';
import { TournamentSetupPage } from '../TournamentSetupPage';

const settings: Tournament['settings'] = { pointsPerSet: 15, numberOfSets: 3, deuceRule: 'no_deuce', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true, numberOfGroups: 0, knockoutFormat: 'bracket' };
const base = { date: '2026-10-31', venue: 'Hall', numberOfCourts: 3, status: 'group_stage' as const, format: 'pool_to_bracket' as const, settings, createdAt: '', updatedAt: '' };

function SetupOrLanded() {
  const { id } = useParams();
  return id === 'md' ? <TournamentSetupPage /> : <p>landed on {id} setup</p>;
}

describe('Settings opened on a category', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  });

  it("goes to the event's Settings instead of the category's own setup page", () => {
    useTournamentStore.setState({
      tournaments: {
        parent: { ...base, id: 'parent', name: 'Autumn', eventMode: 'tourny_style', tournyStyleEnabled: true, childTournamentIds: ['md'] },
        md: { ...base, id: 'md', name: "Autumn — Men's Doubles", parentTournamentId: 'parent', categoryId: 'cat-md', categoryLabel: "Men's Doubles" },
      },
      activeTournamentId: 'md',
    });
    render(
      <MemoryRouter initialEntries={['/tournament/md/setup']}>
        <Routes>
          <Route path="/tournament/:id/setup" element={<SetupOrLanded />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('landed on parent setup')).toBeTruthy();
  });
});
