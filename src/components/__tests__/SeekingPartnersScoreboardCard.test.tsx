import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { SeekingPartnersScoreboardCard } from '../SeekingPartnersScoreboardCard';
import { SEEKING_PARTNERS_SECTION_ID } from '../SeekingPartnersPublic';
import { useSeekingPartnersStore } from '../../stores/seekingPartnersStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1', name: 'Spring Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 2,
    status: 'registration', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '2026-05-01T10:00:00.000Z', updatedAt: '2026-05-01T10:00:00.000Z', ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.pathname}|{JSON.stringify(location.state)}</div>;
}

function setup(tournament: Tournament, partners: Record<string, { id: string; categoryId: string; firstName: string; note?: string }>, extra: Tournament[] = []) {
  useTournamentStore.setState({
    tournaments: Object.fromEntries([tournament, ...extra].map((t) => [t.id, t])),
    activeTournamentId: null,
  });
  useSeekingPartnersStore.setState({ partners, loaded: true });
  return render(
    <MemoryRouter initialEntries={[`/tournament/${tournament.id}/scoreboard`]}>
      <Routes>
        <Route path="/tournament/:id/scoreboard" element={<SeekingPartnersScoreboardCard tournament={tournament} />} />
        <Route path="/tournament/:id/join" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

describe('SeekingPartnersScoreboardCard', () => {
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    useSeekingPartnersStore.getState().reset();
  });

  it('renders a grouped list with first name and note', () => {
    const parent = makeTournament({ id: 'p', childTournamentIds: ['a', 'b'], tournyStyleEnabled: true });
    const a = makeTournament({ id: 'a', parentTournamentId: 'p', categoryLabel: 'Mixed' });
    const b = makeTournament({ id: 'b', parentTournamentId: 'p', categoryLabel: "Men's" });
    setup(parent, {
      s1: { id: 's1', categoryId: 'a', firstName: 'Anna', note: 'evenings' },
      s2: { id: 's2', categoryId: 'b', firstName: 'Bo' },
    }, [a, b]);
    expect(screen.getByRole('heading', { name: 'Looking for a partner' })).toBeTruthy();
    const mixed = screen.getByRole('heading', { name: 'Mixed' }).parentElement as HTMLElement;
    expect(within(mixed).getByText('Anna')).toBeTruthy();
    expect(within(mixed).getByText('evenings')).toBeTruthy();
    expect(screen.getByRole('heading', { name: "Men's" })).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('hides when the list is empty', () => {
    setup(makeTournament(), {});
    expect(screen.queryByTestId('scoreboard-seeking-partners')).toBeNull();
  });

  it('hides when registration is closed', () => {
    setup(makeTournament({ status: 'group_stage' }), { s1: { id: 's1', categoryId: 't1', firstName: 'Anna' } });
    expect(screen.queryByTestId('scoreboard-seeking-partners')).toBeNull();
  });

  it('ignores partners of categories that are not open', () => {
    setup(makeTournament(), { s1: { id: 's1', categoryId: 'other', firstName: 'Ghost' } });
    expect(screen.queryByTestId('scoreboard-seeking-partners')).toBeNull();
  });

  it('Team up links to the parent registration page and its partners section', () => {
    const parent = makeTournament({ id: 'p', childTournamentIds: ['a'], tournyStyleEnabled: true });
    const a = makeTournament({ id: 'a', parentTournamentId: 'p', categoryLabel: 'Mixed' });
    setup(a, { s1: { id: 's1', categoryId: 'a', firstName: 'Anna' } }, [parent]);
    fireEvent.click(screen.getByRole('link', { name: /Team up with Anna/ }));
    const location = screen.getByTestId('location').textContent;
    expect(location).toContain('/tournament/p/join');
    expect(location).toContain(SEEKING_PARTNERS_SECTION_ID);
  });

  it('collapses beyond five entries on small screens and expands with Show all', () => {
    const partners = Object.fromEntries(
      ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((n) => [n, { id: n, categoryId: 't1', firstName: `P${n}` }])
    );
    setup(makeTournament(), partners);
    const hidden = () => screen.getAllByRole('listitem', { hidden: true }).filter((li) => li.className.includes('hidden sm:flex'));
    expect(hidden()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /Show all 7/ }));
    expect(hidden()).toHaveLength(0);
    expect(screen.getByRole('button', { name: /Show fewer/ }).getAttribute('aria-expanded')).toBe('true');
  });

  it('never renders contact or payment data', () => {
    setup(makeTournament(), {
      s1: { id: 's1', categoryId: 't1', firstName: 'Anna', phone: '+46701234567', email: 'a@b.se', paymentStatus: 'paid' } as never,
    });
    expect(document.body.textContent).not.toMatch(/\+46|@|paid/i);
  });
});
