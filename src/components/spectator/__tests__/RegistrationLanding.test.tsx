import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegistrationLanding } from '../RegistrationLanding';
import { useTournamentStore } from '../../../stores/tournamentStore';
import { usePairStore } from '../../../stores/pairStore';
import { useSeekingPartnersStore } from '../../../stores/seekingPartnersStore';
import type { Pair, Tournament } from '../../../types';

const NOW = Date.parse('2026-10-10T10:00:00.000Z');
const iso = (days: number) => new Date(NOW + days * 86_400_000).toISOString();

function base(id: string, over: Partial<Tournament> = {}): Tournament {
  return {
    id, name: id, date: '2026-10-31', venue: 'Täby Hall', numberOfCourts: 4, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 1, deuceRule: 'standard', pairsAdvancingPerGroup: 2, thirdPlacePlayoff: true },
    createdAt: iso(-30), updatedAt: iso(-1), ...over,
  };
}

function seed(root: Partial<Tournament> = {}, teams = 2) {
  const tournaments = {
    evt: base('evt', {
      name: 'Autumn Open', startsAt: iso(21), endsAt: iso(21.25), registrationOpensAt: iso(-5), registrationDeadlineAt: iso(14),
      eventMode: 'tourny_style', tournyStyleEnabled: true, childTournamentIds: ['c1', 'c2'],
      tournyStyleCategories: [{ id: 'k1', name: "Men's Doubles", isActive: true }, { id: 'k2', name: 'Mixed Doubles', isActive: true }],
      ...root,
    }),
    c1: base('c1', { parentTournamentId: 'evt', categoryId: 'k1', categoryLabel: "Men's Doubles", status: root.status ?? 'registration' }),
    c2: base('c2', { parentTournamentId: 'evt', categoryId: 'k2', categoryLabel: 'Mixed Doubles', status: root.status ?? 'registration' }),
  };
  const pairs: Record<string, Pair> = {};
  for (let i = 0; i < teams; i++) {
    pairs[`a${i}`] = {
      id: `a${i}`, teamName: `Erik${i} / Jonas${i}`, tournamentId: 'c1', isActive: true, createdAt: 'x',
      player1: { id: 'p1', name: `Erik${i}`, phone: '+46700000001', email: 'secret1@example.com' } as Pair['player1'],
      player2: { id: 'p2', name: `Jonas${i}`, phone: '+46700000002' } as Pair['player2'],
      paymentStatus: 'paid',
    };
  }
  useTournamentStore.setState({ tournaments, activeTournamentId: 'evt' });
  usePairStore.setState({ pairs });
  useSeekingPartnersStore.getState().setPartners({ s1: { id: 's1', categoryId: 'c2', firstName: 'Linda' } });
  return tournaments.evt;
}

function renderLanding(tournament: Tournament) {
  return render(
    <MemoryRouter>
      <RegistrationLanding
        tournament={tournament} syncStatus="synced" updatedAt="10:00" onShare={vi.fn()} onRefresh={vi.fn()}
        refreshing={false} logoSrc="logo.png" clubName="Shuttle Smashers Club"
      />
    </MemoryRouter>
  );
}

describe('RegistrationLanding', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    Element.prototype.scrollIntoView = vi.fn() as unknown as typeof Element.prototype.scrollIntoView;
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
    usePairStore.setState({ pairs: {} });
    useSeekingPartnersStore.getState().reset();
  });

  it('renders the hero facts, categories with fees and counts, and registered teams', () => {
    renderLanding(seed());
    expect(screen.getByRole('heading', { level: 1, name: 'Autumn Open' })).toBeTruthy();
    expect(screen.getByTestId('registration-status-chip').textContent).toContain('Registration open');
    expect(screen.getByTestId('starts-in').textContent).toBe('21 days');
    expect(screen.getByText('Täby Hall')).toBeTruthy();
    const maps = screen.getByRole('link', { name: /Open in maps/ });
    expect(maps.getAttribute('href')).toBe('https://www.google.com/maps/search/?api=1&query=T%C3%A4by%20Hall');
    expect(screen.getByRole('button', { name: /Add to calendar/ })).toBeTruthy();

    const cards = screen.getAllByTestId('category-card');
    expect(cards.map((c) => within(c).getByRole('heading').textContent)).toEqual(["Men's Doubles", 'Mixed Doubles']);
    expect(cards[0].textContent).toContain('300 SEK');
    expect(cards[0].textContent).toContain('150 SEK per person');
    expect(cards[0].textContent).toContain('2 teams registered');
    expect(cards[1].textContent).toContain('1 looking for a partner');

    expect(screen.getByText('Erik0 / Jonas0')).toBeTruthy();
    expect(screen.getByText('Erik1 / Jonas1')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Registered teams' }).parentElement?.textContent).toContain('2');
  });

  it('never shows player contacts or payment data', () => {
    renderLanding(seed());
    const text = document.body.textContent || '';
    expect(text).not.toContain('+46700000001');
    expect(text).not.toContain('secret1@example.com');
    expect(text.toLowerCase()).not.toContain('paid');
  });

  it('links the CTAs to the join page, preselecting category or solo', () => {
    renderLanding(seed());
    const hero = screen.getByTestId('registration-card');
    expect(within(hero).getByRole('link', { name: /Register your team/ }).getAttribute('href')).toBe('/tournament/evt/join');
    expect(within(hero).getByRole('link', { name: /Register without a partner/ }).getAttribute('href')).toBe('/tournament/evt/join');
    expect(screen.getByRole('link', { name: 'Register in Mixed Doubles' }).getAttribute('href')).toBe('/tournament/evt/join');
  });

  it('shows no zero stat tiles, ring or live section', () => {
    renderLanding(seed());
    expect(screen.queryByTestId('spectator-stats')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByText('Live now')).toBeNull();
    const nav = screen.getByRole('navigation', { name: 'Sections' });
    expect(within(nav).getAllByRole('button').map((b) => (b.textContent || '').replace(/\d+$/, ''))).toEqual(['Overview', 'Categories', 'Teams', 'Partners', 'Rules']);
  });

  it('has a friendly empty state with a CTA when nobody has registered', () => {
    renderLanding(seed({}, 0));
    const empty = screen.getByTestId('teams-empty');
    expect(empty.textContent).toContain('Be the first to register');
    expect(within(empty).getByRole('link', { name: /Register your team/ })).toBeTruthy();
  });

  it('shows the closed state without register buttons once the deadline has passed', () => {
    renderLanding(seed({ registrationDeadlineAt: iso(-1) }));
    expect(screen.getByTestId('registration-status-chip').textContent).toContain('Registration closed');
    expect(screen.getByTestId('groups-placeholder').textContent).toContain('Groups will be drawn soon');
    expect(screen.queryByRole('link', { name: /Register your team/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Register without a partner/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Register in Mixed Doubles' })).toBeNull();
    expect(screen.getByText('Erik0 / Jonas0')).toBeTruthy();
    expect(screen.getByTestId('starts-in')).toBeTruthy();
  });

  it('downloads an .ics when Add to calendar is pressed', () => {
    const createObjectURL = vi.fn(() => 'blob:x');
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderLanding(seed());
    act(() => { fireEvent.click(screen.getByRole('button', { name: /Add to calendar/ })); });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });
});
