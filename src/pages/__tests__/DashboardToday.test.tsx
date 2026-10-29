import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { DashboardPage } from '../DashboardPage';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { useToastStore } from '../../stores/toastStore';
import { authWrapper } from '../../test/authHarness';
import type { Court, Match, Pair, Tournament } from '../../types';
import type { UserRole } from '../../types/auth';
import type { RegistrationRequest } from '../../types';

const NOW = '2026-05-01T10:00:00.000Z';
const TID = 'tournament-1';
const emptyScore = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: TID, name: 'Spring Cup', date: '2026-05-02', startsAt: '2026-05-02T09:00:00', endsAt: '2026-05-02T17:00:00',
    venue: 'Main Hall', numberOfCourts: 2, status: 'group_stage', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true, knockoutFormat: 'bracket' },
    createdAt: NOW, updatedAt: NOW, ...overrides,
  };
}
function makePair(id: string, teamName: string, overrides: Partial<Pair> = {}): Pair {
  return {
    id, teamName, tournamentId: TID, isActive: true, checkedIn: true, createdAt: NOW,
    player1: { id: `${id}-1`, name: `${teamName} One` }, player2: { id: `${id}-2`, name: `${teamName} Two` }, ...overrides,
  };
}
function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'm1', tournamentId: TID, pair1Id: 'p1', pair2Id: 'p2', score: emptyScore, status: 'scheduled', stage: 'group',
    groupId: 'g1', round: 1, scheduledTime: '2026-05-02T09:00:00', createdAt: NOW, ...overrides,
  };
}
function makeCourt(overrides: Partial<Court> = {}): Court {
  return { id: 'c1', tournamentId: TID, name: 'Court 1', status: 'available', matchesPlayed: 0, ...overrides };
}

function seedPlay() {
  useTournamentStore.setState({ tournaments: { [TID]: makeTournament() }, activeTournamentId: TID });
  usePairStore.setState({
    pairs: { p1: makePair('p1', 'Alpha'), p2: makePair('p2', 'Bravo'), p3: makePair('p3', 'Charlie'), p4: makePair('p4', 'Delta') },
  });
  useGroupStore.setState({
    groups: { g1: { id: 'g1', tournamentId: TID, name: 'A', pairIds: ['p1', 'p2', 'p3', 'p4'], matchIds: ['m-live', 'm-next'], createdAt: NOW } },
  });
  useMatchStore.setState({
    matches: {
      'm-live': makeMatch({ id: 'm-live', status: 'in_progress', courtId: 'c1' }),
      'm-next': makeMatch({ id: 'm-next', pair1Id: 'p3', pair2Id: 'p4', courtId: 'c2' }),
    },
  });
  useCourtStore.setState({
    courts: {
      c1: makeCourt({ status: 'in_use', currentMatchId: 'm-live' }),
      c2: makeCourt({ id: 'c2', name: 'Court 2' }),
    },
  });
}

function seedPrep() {
  useTournamentStore.setState({
    tournaments: { [TID]: makeTournament({ status: 'registration', registrationInfo: { entryFeePerTeam: 300 } } as Partial<Tournament>) },
    activeTournamentId: TID,
  });
  usePairStore.setState({
    pairs: {
      p1: makePair('p1', 'Alpha', { paymentStatus: 'paid', paymentConfirmed: true }),
      p2: makePair('p2', 'Bravo'),
      p3: makePair('p3', 'Charlie'),
      p4: makePair('p4', 'Delta'),
    },
  });
  useCourtStore.setState({ courts: { c1: makeCourt() } });
}

function renderToday(role: UserRole) {
  const Wrapper = authWrapper(role);
  return render(
    <MemoryRouter initialEntries={[`/tournament/${TID}/dashboard`]}>
      <Wrapper>
        <Routes>
          <Route path="/tournament/:id/dashboard" element={<DashboardPage />} />
        </Routes>
      </Wrapper>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  useRegistrationRequestStore.setState({ requests: {} });
});
afterEach(() => {
  cleanup();
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  usePairStore.setState({ pairs: {} });
  useGroupStore.setState({ groups: {} });
  useMatchStore.setState({ matches: {} });
  useCourtStore.setState({ courts: {} });
  useRegistrationRequestStore.setState({ requests: {} });
  useToastStore.setState({ toasts: [] });
  localStorage.clear();
});

describe('Today: play phase', () => {
  beforeEach(seedPlay);

  it('keeps the tournament name as the one h2 and shows the Now card and courts strip', () => {
    renderToday('owner');
    expect(screen.getByRole('heading', { level: 2, name: 'Spring Cup' })).toBeTruthy();
    const now = screen.getByRole('region', { name: 'Now playing' });
    expect(within(now).getByText(/Alpha/)).toBeTruthy();
    const scoring = within(now).getByRole('link', { name: 'Continue scoring' });
    expect(scoring.getAttribute('href')).toBe(`/tournament/${TID}/groups?match=m-live`);
    const courts = screen.getByRole('region', { name: 'Courts' });
    expect(within(courts).getAllByRole('link')).toHaveLength(2);
    expect(within(courts).getAllByRole('link')[0].getAttribute('href')).toBe(`/tournament/${TID}/operations`);
  });

  it('has no Tournament Readiness, Health or Command Center cards any more', () => {
    renderToday('owner');
    expect(screen.queryByText('Tournament Readiness')).toBeNull();
    expect(screen.queryByText('Tournament Health')).toBeNull();
    expect(screen.queryByText('Command Center')).toBeNull();
    expect(screen.queryByText('Quick Actions')).toBeNull();
  });

  it('header carries only Spectator view and Share; link/export actions moved to Share', () => {
    renderToday('owner');
    expect(screen.getByRole('link', { name: /Spectator view/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Share$/ }).getAttribute('href')).toBe(`/tournament/${TID}/share`);
    expect(screen.queryByText(/Copy spectator link/i)).toBeNull();
    expect(screen.queryByText(/Export CSV/i)).toBeNull();
    expect(screen.queryByText(/Print Bracket/i)).toBeNull();
  });

  it('shows no payments strip on game day, even for the owner', () => {
    renderToday('owner');
    expect(screen.queryByText('Payments')).toBeNull();
    expect(screen.queryByText(/SEK/)).toBeNull();
  });

  it('editor sees Announce (canPostAnnouncements) and Walkover but no payments', () => {
    renderToday('editor');
    expect(screen.getByRole('link', { name: /Announce/ }).getAttribute('href')).toBe(`/tournament/${TID}/announcements`);
    expect(screen.getByRole('link', { name: /Walkover/ }).getAttribute('href')).toBe(`/tournament/${TID}/operations?action=withdraw`);
    expect(screen.getByRole('link', { name: /^Share$/ })).toBeTruthy();
    expect(screen.queryByText(/Payments/)).toBeNull();
  });

  it('scorekeeper sees neither Announce nor Share nor Walkover, but can score', () => {
    renderToday('scorekeeper');
    expect(screen.queryByRole('link', { name: /Announce/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /^Share$/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /Walkover/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Continue scoring' })).toBeTruthy();
  });

  it('viewer only gets a read-only link to the live match', () => {
    renderToday('viewer');
    expect(screen.queryByRole('link', { name: 'Continue scoring' })).toBeNull();
    expect(screen.getByRole('link', { name: 'View match' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: /Announce/ })).toBeNull();
  });

  it('collapses a clean list into one "All checks pass" row', () => {
    renderToday('owner');
    // Court 2's queued match has a court and time, every team is checked in, courts are fine.
    expect(screen.getByTestId('today-all-clear').textContent).toContain('All checks pass');
    expect(screen.queryByRole('region', { name: 'Needs attention' })).toBeNull();
  });

  it('lists only what fails in one Needs attention card', () => {
    usePairStore.setState({ pairs: { ...usePairStore.getState().pairs, p4: makePair('p4', 'Delta', { checkedIn: false }) } });
    renderToday('owner');
    const attention = screen.getByRole('region', { name: 'Needs attention' });
    expect(within(attention).getByText('1 unconfirmed check-in')).toBeTruthy();
  });

  it('starts the next match from the Now card when nothing is live and a court is free', () => {
    useMatchStore.setState({ matches: { 'm-next': makeMatch({ id: 'm-next', courtId: 'c2' }) } });
    useCourtStore.setState({ courts: { c1: makeCourt(), c2: makeCourt({ id: 'c2', name: 'Court 2' }) } });
    renderToday('owner');
    const now = screen.getByRole('region', { name: 'Up next' });
    expect(within(now).getByRole('button', { name: 'Start on Court 2' })).toBeTruthy();
  });

  it('Start next never moves a group match off its group court: it starts the match that belongs to the free court', () => {
    useGroupStore.setState({
      groups: {
        g1: { id: 'g1', tournamentId: TID, name: 'A', pairIds: ['p1', 'p2'], matchIds: ['m-a'], courtId: 'c1', createdAt: NOW },
        g2: { id: 'g2', tournamentId: TID, name: 'B', pairIds: ['p3', 'p4'], matchIds: ['m-b'], courtId: 'c2', createdAt: NOW },
      },
    });
    useMatchStore.setState({
      matches: {
        'm-a': makeMatch({ id: 'm-a', courtId: 'c1' }),
        'm-b': makeMatch({ id: 'm-b', groupId: 'g2', pair1Id: 'p3', pair2Id: 'p4', courtId: 'c2', scheduledTime: '2026-05-02T09:30:00' }),
      },
    });
    useCourtStore.setState({ courts: { c1: makeCourt({ status: 'maintenance' }), c2: makeCourt({ id: 'c2', name: 'Court 2' }) } });
    renderToday('owner');
    const now = screen.getByRole('region', { name: 'Up next' });
    expect(within(now).getByText(/Charlie/)).toBeTruthy();
    fireEvent.click(within(now).getByRole('button', { name: 'Start on Court 2' }));
    const matches = useMatchStore.getState().matches;
    expect(matches['m-b'].status).toBe('in_progress');
    expect(matches['m-a'].status).toBe('scheduled');
    expect(matches['m-a'].courtId).toBe('c1');
  });

  it('counts a match on a deleted court as needing a court', () => {
    useMatchStore.setState({ matches: { 'm-next': makeMatch({ id: 'm-next', pair1Id: 'p3', pair2Id: 'p4', courtId: 'deleted-court' }) } });
    renderToday('owner');
    const attention = screen.getByRole('region', { name: 'Needs attention' });
    expect(within(attention).getByText('1 match need a court or time')).toBeTruthy();
  });
});

describe('Today: prep phase', () => {
  beforeEach(seedPrep);

  it('owner and admin see the payments strip linking to Teams, filtered to unpaid', () => {
    for (const role of ['owner', 'admin'] as const) {
      renderToday(role);
      const strip = screen.getByRole('link', { name: /Payments/ });
      expect(strip.getAttribute('href')).toBe(`/tournament/${TID}/registration?view=teams&filter=unpaid`);
      expect(strip.textContent).toMatch(/1 of 4 paid/);
      cleanup();
    }
  });

  it.each<UserRole>(['editor', 'scorekeeper', 'viewer'])('%s sees no payments anything', (role) => {
    renderToday(role);
    expect(screen.queryByText(/Payments/)).toBeNull();
    expect(screen.queryByText(/SEK/)).toBeNull();
  });

  it('shows the read-only registration strip; Edit only for owner/admin', () => {
    renderToday('editor');
    expect(screen.getByText(/new sign-ups added automatically/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull();
    cleanup();
    renderToday('owner');
    expect(screen.getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe(`/tournament/${TID}/setup?section=registration`);
  });

  it('links "n requests need review" to Teams > Inbox for people who manage teams', () => {
    const person = { name: 'New Person', phone: '+46700000001', email: 'new@example.com' };
    const request = {
      id: 'r1', tournamentId: TID, type: 'team_registration', status: 'pending', createdAt: NOW, updatedAt: NOW,
      teamName: 'Newcomers', requester: person, player1: person, player2: { ...person, name: 'Other', phone: '+46700000002', email: 'o@example.com' },
    } as unknown as RegistrationRequest;
    useRegistrationRequestStore.setState({ requests: { r1: request } });
    renderToday('editor');
    expect(screen.getByText(/1 request needs review/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Review requests (1)' }).getAttribute('href')).toBe(`/tournament/${TID}/registration?view=requests`);
    cleanup();
    renderToday('scorekeeper');
    expect(screen.queryByText(/need.* review/)).toBeNull();
    expect(screen.queryByRole('link', { name: /Review requests/ })).toBeNull();
  });

  it('offers Proceed to Groups when there are enough teams, to those who may start the stage', () => {
    renderToday('owner');
    expect(screen.getByRole('link', { name: /Proceed to Groups/ }).getAttribute('href')).toBe(`/tournament/${TID}/registration`);
    cleanup();
    renderToday('viewer');
    expect(screen.queryByRole('link', { name: /Proceed to Groups/ })).toBeNull();
  });
});
