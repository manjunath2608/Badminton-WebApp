import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthContext, type AuthContextValue } from '../AuthContext';
import { BottomNav } from '../BottomNav';
import { useTournamentStore } from '../../stores/tournamentStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import type { Match, Pair, Tournament } from '../../types';
import type { UserRole } from '../../types/auth';

const NOW = '2026-05-01T10:00:00.000Z';
const empty = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 't1', name: 'Spring Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 2, status: 'registration', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: NOW, updatedAt: NOW, ...overrides,
  };
}
function pair(id: string): Pair {
  return { id, teamName: id, tournamentId: 't1', isActive: true, createdAt: NOW, player1: { id: `${id}1`, name: `${id} one` }, player2: { id: `${id}2`, name: `${id} two` } };
}
function groupMatch(status: Match['status']): Match {
  return { id: 'm1', tournamentId: 't1', groupId: 'g1', pair1Id: 'a', pair2Id: 'b', status, stage: 'group', score: empty, createdAt: NOW } as Match;
}

/** Registration phase: 4 teams, nothing generated yet. */
function seedPrep() {
  useTournamentStore.setState({ tournaments: { t1: tournament() } });
  usePairStore.setState({ pairs: Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [id, pair(id)])) });
  useGroupStore.setState({ groups: {} });
  useMatchStore.setState({ matches: {} });
}
/** Group stage with one unfinished match: Knockout is locked. */
function seedPlay(overrides: Partial<Tournament> = {}) {
  useTournamentStore.setState({ tournaments: { t1: tournament({ status: 'group_stage', ...overrides }) } });
  usePairStore.setState({ pairs: Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [id, pair(id)])) });
  useGroupStore.setState({ groups: { g1: { id: 'g1', tournamentId: 't1', name: 'A', pairIds: ['a', 'b', 'c', 'd'], matchIds: ['m1'], createdAt: NOW } } });
  useMatchStore.setState({ matches: { m1: groupMatch('scheduled') } });
}
/** Round robin whose only group match is complete: the event is done. */
function seedDone() {
  useTournamentStore.setState({ tournaments: { t1: tournament({ status: 'group_stage', format: 'round_robin' }) } });
  usePairStore.setState({ pairs: Object.fromEntries(['a', 'b', 'c', 'd'].map((id) => [id, pair(id)])) });
  useGroupStore.setState({ groups: { g1: { id: 'g1', tournamentId: 't1', name: 'A', pairIds: ['a', 'b', 'c', 'd'], matchIds: ['m1'], createdAt: NOW } } });
  useMatchStore.setState({ matches: { m1: groupMatch('completed') } });
}

function auth(role: UserRole): AuthContextValue {
  return {
    user: { uid: role, email: `${role}@example.com`, displayName: role } as AuthContextValue['user'],
    appUser: { uid: role, email: `${role}@example.com`, displayName: role, photoURL: null, phoneNumber: null, role, isOwner: role === 'owner', createdAt: NOW, lastLoginAt: NOW },
    loading: false,
    signInWithGoogle: async () => {}, signInWithEmail: async () => {}, signUpWithEmail: async () => {}, signOut: async () => {},
    isConfigured: true, error: null, clearError: () => {},
  };
}

function renderNav(role: UserRole = 'owner', path = '/tournament/t1/dashboard') {
  return render(
    <AuthContext.Provider value={auth(role)}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/tournament/:id/*" element={<BottomNav />} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

function tabKeys(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Tournament' });
  return Array.from(nav.querySelectorAll('[data-nav-tab]')).map((el) => el.getAttribute('data-nav-tab') ?? '');
}
function tabLabels(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Tournament' });
  return within(nav).getAllByRole('button').map((b) => b.textContent ?? '');
}
const more = () => screen.getByRole('button', { name: /more/i });

describe('BottomNav', () => {
  beforeEach(seedPrep);
  afterEach(cleanup);

  it('shows 4 tabs plus More, in prep for an owner', () => {
    renderNav('owner');
    expect(tabKeys()).toEqual(['dashboard', 'registration', 'groups', 'setup', 'more']);
    expect(tabLabels()).toEqual(['Today', 'Teams', 'Groups', 'Settings', 'More']);
  });

  it('marks the current tab and not More', () => {
    renderNav('owner', '/tournament/t1/registration');
    const nav = screen.getByRole('navigation', { name: 'Tournament' });
    const current = nav.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0].textContent).toBe('Teams');
    expect(more().className).not.toContain('text-primary-700');
  });

  it('highlights More when the current page is not a tab', () => {
    renderNav('owner', '/tournament/t1/courts');
    const nav = screen.getByRole('navigation', { name: 'Tournament' });
    expect(nav.querySelectorAll('[aria-current="page"]')).toHaveLength(0);
    expect(more().className).toContain('text-primary-700');
  });

  it('treats the bare tournament URL as Today', () => {
    renderNav('owner', '/tournament/t1');
    expect(screen.getByRole('button', { name: 'Today' }).getAttribute('aria-current')).toBe('page');
  });

  it('editor in prep gets Stats instead of Settings, and no Settings anywhere', () => {
    renderNav('editor');
    expect(tabLabels()).toEqual(['Today', 'Teams', 'Groups', 'Stats', 'More']);
    fireEvent.click(more());
    expect(screen.queryByRole('button', { name: /^settings$/i })).toBeNull();
    expect(screen.getByRole('button', { name: /share & qr codes/i })).toBeTruthy();
  });

  it('game day, knockout still locked: Announce takes the slot and Knockout sits in More, disabled with its reason', () => {
    seedPlay();
    renderNav('editor');
    expect(tabLabels()).toEqual(['Today', 'Live', 'Groups', 'Announce', 'More']);
    const nav = screen.getByRole('navigation', { name: 'Tournament' });
    for (const tab of within(nav).getAllByRole('button')) expect((tab as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(more());
    const knockout = screen.getByRole('button', { name: /knockout/i }) as HTMLButtonElement;
    expect(knockout.disabled).toBe(true);
    expect(knockout.textContent).toMatch(/finish all group matches first/i);
  });

  it('game day, single elimination has no Groups stage: Announce replaces it', () => {
    seedPlay({ format: 'single_elimination' });
    renderNav('owner');
    expect(tabLabels()).toEqual(['Today', 'Live', 'Knockout', 'Announce', 'More']);
  });

  it('game day scorekeeper: no Announce tab, no Share, no Settings', () => {
    seedPlay();
    renderNav('scorekeeper');
    expect(tabLabels()).toEqual(['Today', 'Live', 'Groups', 'Stats', 'More']);
    fireEvent.click(more());
    expect(screen.queryByRole('button', { name: /share & qr codes/i })).toBeNull();
    expect(screen.queryByRole('button', { name: /^settings$/i })).toBeNull();
    // Announcements stay viewable from More
    expect(screen.getByRole('button', { name: /announcements/i })).toBeTruthy();
  });

  it('game day viewer: Today, Groups, Stats, Teams while knockout is locked', () => {
    seedPlay();
    renderNav('viewer');
    expect(tabLabels()).toEqual(['Today', 'Groups', 'Stats', 'Teams', 'More']);
  });

  it('done: Today, Stats, Teams, History', () => {
    seedDone();
    renderNav('owner');
    expect(tabLabels()).toEqual(['Today', 'Stats', 'Teams', 'History', 'More']);
  });

  it('never makes Share a tab, in every phase', () => {
    for (const seed of [seedPrep, seedPlay, seedDone]) {
      seed();
      const view = renderNav('owner');
      expect(tabKeys()).not.toContain('share');
      view.unmount();
    }
  });

  it('More lists remaining pages with More-sheet labels (locked Knockout last), then the unchanged share group', () => {
    seedPlay();
    renderNav('owner');
    fireEvent.click(more());
    const pages = screen.getByRole('group', { name: 'Pages' });
    const labels = within(pages).getAllByRole('button').map((b) => b.textContent ?? '');
    expect(labels.map((l) => l.replace(/Finish all.*$/i, ''))).toEqual([
      'Teams', 'Courts', 'Stats', 'Share & QR codes', 'History', 'Settings', 'Knockout',
    ]);
    expect(screen.getByRole('group', { name: 'Share and spectator view' })).toBeTruthy();
  });
});
