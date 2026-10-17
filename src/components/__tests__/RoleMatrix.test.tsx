/**
 * Role matrix (UI restructure, Package F phase 2).
 *
 * Local mode is always the owner, so the Playwright matrix cannot see the other roles. This file
 * renders the real shell and pages with mocked auth (src/test/authHarness.tsx) for every role and
 * asserts the spec: tabs per phase x role (spec 2a with the organizer overrides), payments invisible
 * to everyone but owner/admin (Today, Teams, Share, bell, CSV), the registration strip without Edit for
 * editors, Settings denied below admin, Announcements posting for owner/admin/editor only, and
 * scorekeepers who score but do not manage.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { BottomNav } from '../BottomNav';
import { Layout } from '../Layout';
import { NotificationBell } from '../NotificationBell';
import { ContactAllActions } from '../TeamContacts';
import { DashboardPage } from '../../pages/DashboardPage';
import { PairRegistrationPage } from '../../pages/PairRegistrationPage';
import { TournamentSetupPage } from '../../pages/TournamentSetupPage';
import { SharePage } from '../../pages/SharePage';
import { AnnouncementsPage } from '../../pages/AnnouncementsPage';
import { LiveOperationsPage } from '../../pages/LiveOperationsPage';
import { useAnnouncementStore } from '../../stores/announcementStore';
import { useCourtStore } from '../../stores/courtStore';
import { useGroupStore } from '../../stores/groupStore';
import { useMatchStore } from '../../stores/matchStore';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationNotificationStore } from '../../stores/registrationNotificationStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { authWrapper } from '../../test/authHarness';
import { notificationForRequest, saveRegistrationNotificationState } from '../../utils/registrationNotifications';
import * as contactsExport from '../../utils/contactsExport';
import type { Court, Match, Pair, Tournament } from '../../types';
import type { RegistrationRequest } from '../../types/registrationRequest';
import type { UserRole } from '../../types/auth';

const NOW = '2026-05-01T10:00:00.000Z';
const TID = 't1';
const ALL_ROLES: UserRole[] = ['owner', 'admin', 'editor', 'scorekeeper', 'viewer'];
const PAYMENT_ROLES: UserRole[] = ['owner', 'admin'];
const NO_PAYMENT_ROLES: UserRole[] = ['editor', 'scorekeeper', 'viewer'];
const ANNOUNCE_ROLES: UserRole[] = ['owner', 'admin', 'editor'];
const emptyScore = { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false };
const doneScore = { sets: [{ pair1Points: 21, pair2Points: 10, isComplete: true, winnerId: 'a' }], setsWonByPair1: 1, setsWonByPair2: 0, totalPointsPair1: 21, totalPointsPair2: 10, winnerId: 'a', isComplete: true };

// ---------------------------------------------------------------------------------------------
// Seeds
// ---------------------------------------------------------------------------------------------

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: TID, name: 'Spring Cup', date: '2026-05-02', startsAt: '2026-05-02T09:00:00', endsAt: '2026-05-02T17:00:00',
    venue: 'Hall', numberOfCourts: 2, status: 'registration', format: 'pool_to_bracket',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true, knockoutFormat: 'bracket' },
    registrationInfo: { entryFeePerTeam: 300 },
    registrationDeadlineAt: '2099-05-01T10:00:00.000Z',
    createdAt: NOW, updatedAt: NOW, ...overrides,
  } as Tournament;
}
function pair(id: string, overrides: Partial<Pair> = {}): Pair {
  return {
    id, teamName: id, tournamentId: TID, isActive: true, checkedIn: true, createdAt: NOW,
    player1: { id: `${id}1`, name: `${id} one`, email: `${id}@example.com`, phone: '+46701234567' },
    player2: { id: `${id}2`, name: `${id} two` }, ...overrides,
  };
}
function fourPairs() {
  return {
    a: pair('a', { teamName: 'Alpha', paymentStatus: 'paid', paymentConfirmed: true }),
    b: pair('b', { teamName: 'Bravo' }), c: pair('c', { teamName: 'Charlie' }), d: pair('d', { teamName: 'Delta' }),
  };
}
function groupMatch(id: string, status: Match['status'], extra: Partial<Match> = {}): Match {
  return {
    id, tournamentId: TID, groupId: 'g1', pair1Id: 'a', pair2Id: 'b', status, stage: 'group',
    score: status === 'completed' ? doneScore : emptyScore, createdAt: NOW, ...extra,
  } as Match;
}
function court(id: string, name: string, extra: Partial<Court> = {}): Court {
  return { id, tournamentId: TID, name, status: 'available', matchesPlayed: 0, ...extra };
}
function resetStores() {
  useTournamentStore.setState({ tournaments: {}, activeTournamentId: null });
  usePairStore.setState({ pairs: {} });
  useGroupStore.setState({ groups: {} });
  useMatchStore.setState({ matches: {} });
  useCourtStore.setState({ courts: {} });
  useRegistrationRequestStore.setState({ requests: {} });
  useAnnouncementStore.setState({ announcements: {} });
}

type Phase = 'prep' | 'play-locked' | 'play-open' | 'done';

function seed(phase: Phase) {
  resetStores();
  const group = { id: 'g1', tournamentId: TID, name: 'A', pairIds: ['a', 'b', 'c', 'd'], matchIds: ['m1', 'm2'], createdAt: NOW };
  if (phase === 'prep') {
    useTournamentStore.setState({ tournaments: { [TID]: tournament() }, activeTournamentId: TID });
    usePairStore.setState({ pairs: fourPairs() });
    useCourtStore.setState({ courts: { c1: court('c1', 'Court 1') } });
    return;
  }
  useTournamentStore.setState({
    tournaments: { [TID]: tournament({ status: 'group_stage', ...(phase === 'done' ? { format: 'round_robin' as const } : {}) }) },
    activeTournamentId: TID,
  });
  usePairStore.setState({ pairs: fourPairs() });
  useGroupStore.setState({ groups: { g1: group } });
  const finished = phase === 'play-open' || phase === 'done';
  useMatchStore.setState({
    matches: {
      m1: groupMatch('m1', finished ? 'completed' : 'in_progress', finished ? {} : { courtId: 'c1' }),
      m2: groupMatch('m2', finished ? 'completed' : 'scheduled', { pair1Id: 'c', pair2Id: 'd' }),
    },
  });
  useCourtStore.setState({
    courts: {
      c1: court('c1', 'Court 1', finished ? {} : { status: 'in_use', currentMatchId: 'm1' }),
      c2: court('c2', 'Court 2'),
    },
  });
}

function renderWithRole(role: UserRole, ui: React.ReactElement, path: string, routePath: string) {
  const Wrapper = authWrapper(role);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Wrapper>
        <Routes>
          <Route path={routePath} element={ui} />
        </Routes>
      </Wrapper>
    </MemoryRouter>,
  );
}

const renderNav = (role: UserRole) => renderWithRole(role, <BottomNav />, `/tournament/${TID}/dashboard`, '/tournament/:id/*');
const renderToday = (role: UserRole) => renderWithRole(role, <DashboardPage />, `/tournament/${TID}/dashboard`, '/tournament/:id/dashboard');
const renderTeams = (role: UserRole, search = '') => renderWithRole(role, <PairRegistrationPage />, `/tournament/${TID}/registration${search}`, '/tournament/:id/registration');

function tabLabels(): string[] {
  const nav = screen.getByRole('navigation', { name: 'Tournament' });
  return within(nav).getAllByRole('button').map((b) => b.textContent ?? '');
}
const more = () => screen.getByRole('button', { name: /more/i });
const PAYMENT_TEXT = /\b(unpaid|paid|reported|payments?|SEK)\b/i;

beforeEach(() => {
  localStorage.clear();
  resetStores();
});
afterEach(() => {
  cleanup();
  resetStores();
  vi.restoreAllMocks();
  localStorage.clear();
});

// ---------------------------------------------------------------------------------------------
// Tabs per phase x role (2a table, organizer overrides: no Stage tab; Groups AND Knockout; a tab is never disabled)
// ---------------------------------------------------------------------------------------------

const EXPECTED_TABS: Record<Phase, Record<UserRole, string[]>> = {
  prep: {
    owner: ['Today', 'Teams', 'Groups', 'Settings'],
    admin: ['Today', 'Teams', 'Groups', 'Settings'],
    editor: ['Today', 'Teams', 'Groups', 'Stats'],
    scorekeeper: ['Today', 'Teams', 'Groups', 'Stats'],
    viewer: ['Today', 'Teams', 'Groups', 'Stats'],
  },
  'play-open': {
    owner: ['Today', 'Live', 'Groups', 'Knockout'],
    admin: ['Today', 'Live', 'Groups', 'Knockout'],
    editor: ['Today', 'Live', 'Groups', 'Knockout'],
    scorekeeper: ['Today', 'Live', 'Groups', 'Knockout'],
    viewer: ['Today', 'Groups', 'Knockout', 'Stats'],
  },
  'play-locked': {
    owner: ['Today', 'Live', 'Groups', 'Announce'],
    admin: ['Today', 'Live', 'Groups', 'Announce'],
    editor: ['Today', 'Live', 'Groups', 'Announce'],
    scorekeeper: ['Today', 'Live', 'Groups', 'Stats'],
    viewer: ['Today', 'Groups', 'Stats', 'Teams'],
  },
  done: {
    owner: ['Today', 'Stats', 'Teams', 'History'],
    admin: ['Today', 'Stats', 'Teams', 'History'],
    editor: ['Today', 'Stats', 'Teams', 'History'],
    scorekeeper: ['Today', 'Stats', 'Teams', 'History'],
    viewer: ['Today', 'Stats', 'Teams', 'History'],
  },
};

describe('bottom nav tabs: phase x role', () => {
  for (const phase of Object.keys(EXPECTED_TABS) as Phase[]) {
    for (const role of ALL_ROLES) {
      it(`${phase} / ${role}`, () => {
        seed(phase);
        renderNav(role);
        expect(tabLabels()).toEqual([...EXPECTED_TABS[phase][role], 'More']);
        // never a disabled tab, never Share as a tab
        const nav = screen.getByRole('navigation', { name: 'Tournament' });
        for (const tab of within(nav).getAllByRole('button')) expect((tab as HTMLButtonElement).disabled).toBe(false);
        expect(screen.queryByRole('button', { name: /^share/i })).toBeNull();
      });
    }
  }

  it('More sheet: Settings only for owner/admin, Share & QR codes only for owner/admin/editor, Knockout disabled with its reason while locked', () => {
    for (const role of ALL_ROLES) {
      seed('play-locked');
      renderNav(role);
      fireEvent.click(more());
      const pages = screen.getByRole('group', { name: 'Pages' });
      const labels = within(pages).getAllByRole('button').map((b) => (b.textContent ?? '').replace(/Finish all.*$/i, ''));
      expect(labels.includes('Settings'), `${role} Settings`).toBe(role === 'owner' || role === 'admin');
      expect(labels.includes('Share & QR codes'), `${role} Share`).toBe(ANNOUNCE_ROLES.includes(role));
      const knockout = within(pages).queryByRole('button', { name: /knockout/i }) as HTMLButtonElement | null;
      if (role === 'scorekeeper' || role === 'viewer' || ANNOUNCE_ROLES.includes(role)) {
        expect(knockout?.disabled, `${role} knockout`).toBe(true);
        expect(knockout?.textContent).toMatch(/finish all group matches first/i);
      }
      cleanup();
    }
  });
});

describe('Layout shell per role', () => {
  function renderLayout(role: UserRole) {
    const Wrapper = authWrapper(role);
    return render(
      <MemoryRouter initialEntries={[`/tournament/${TID}/dashboard`]}>
        <Wrapper>
          <Routes>
            <Route path="/tournament/:id" element={<Layout />}>
              <Route path="dashboard" element={<h2>Page body</h2>} />
            </Route>
          </Routes>
        </Wrapper>
      </MemoryRouter>,
    );
  }

  for (const role of ALL_ROLES) {
    it(`${role}: sidebar has no Dashboard/Ops tiles, and Settings/Share follow the role`, () => {
      seed('play-locked');
      const { container } = renderLayout(role);
      const sidebar = container.querySelector('aside') as HTMLElement;
      const links = within(sidebar).getAllByRole('link').map((l) => l.textContent ?? '');
      expect(links).toContain('Today');
      expect(within(sidebar).queryByText('Dashboard')).toBeNull();
      expect(within(sidebar).queryByText('Advanced Settings')).toBeNull();
      expect(links.includes('Settings'), 'Settings').toBe(role === 'owner' || role === 'admin');
      expect(links.includes('Share & links'), 'Share & links').toBe(ANNOUNCE_ROLES.includes(role));
      // the desktop sidebar is static: Knockout is disabled while locked, for everyone
      const sidebarNav = within(sidebar).getByRole('navigation', { name: 'Tournament' });
      expect((within(sidebarNav).getByRole('button', { name: /knockout/i }) as HTMLButtonElement).disabled).toBe(true);
      // the phone bottom nav is inside the same shell
      expect(screen.getAllByRole('navigation', { name: 'Tournament' }).length).toBeGreaterThanOrEqual(1);
    });
  }
});

// ---------------------------------------------------------------------------------------------
// Payments: visible to owner/admin only, everywhere
// ---------------------------------------------------------------------------------------------

describe('payments are invisible to editor, scorekeeper and viewer', () => {
  it.each(PAYMENT_ROLES)('Today (prep): %s sees the payments strip', (role) => {
    seed('prep');
    renderToday(role);
    expect(screen.getByRole('link', { name: /Payments/ }).getAttribute('href')).toBe(`/tournament/${TID}/registration?view=teams&filter=unpaid`);
  });

  it.each(NO_PAYMENT_ROLES)('Today (prep): %s sees no payment text', (role) => {
    seed('prep');
    const { container } = renderToday(role);
    expect(container.textContent ?? '').not.toMatch(PAYMENT_TEXT);
  });

  it.each(ALL_ROLES)('Today (game day): %s sees no payments strip, not even the owner', (role) => {
    seed('play-locked');
    const { container } = renderToday(role);
    expect(container.textContent ?? '').not.toMatch(/\b(unpaid|payments?|SEK)\b/i);
  });

  it.each(PAYMENT_ROLES)('Teams: %s sees the Payments section and a payment control per team', (role) => {
    seed('prep');
    renderTeams(role);
    expect(screen.getByText('Payments')).toBeTruthy();
    expect(screen.getByRole('radiogroup', { name: /Payment for Alpha/ })).toBeTruthy();
  });

  it.each(NO_PAYMENT_ROLES)('Teams: %s sees no Payments section, no payment control, no unpaid chip, even with ?filter=unpaid', (role) => {
    seed('prep');
    const { container } = renderTeams(role, '?filter=unpaid');
    expect(container.textContent ?? '').not.toMatch(PAYMENT_TEXT);
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('button', { name: /Unpaid only/ })).toBeNull();
  });

  it.each(ALL_ROLES)('Share: %s sees no payment information', (role) => {
    seed('prep');
    const { container } = renderWithRole(role, <SharePage />, `/tournament/${TID}/share`, '/tournament/:id/share');
    expect(container.textContent ?? '').not.toMatch(PAYMENT_TEXT);
  });

  it('bell: a team registration notification never mentions payment, even when the registrant is unpaid', () => {
    const person = { name: 'New Person', phone: '+46700000001', email: 'new@example.com' };
    const request = {
      id: 'r1', tournamentId: TID, type: 'team_registration', status: 'pending', createdAt: NOW, updatedAt: NOW,
      teamName: 'Newcomers', requester: person, player1: person, player2: { ...person, name: 'Other' },
      paymentStatus: 'unpaid',
    } as unknown as RegistrationRequest;
    const notification = notificationForRequest(request, { [TID]: tournament() });
    expect(notification?.message).toMatch(/New team: New Person \/ Other/);
    expect(notification?.message).not.toMatch(PAYMENT_TEXT);
  });

  it.each(['scorekeeper', 'viewer'] as UserRole[])('bell: %s gets no registration entries at all', (role) => {
    saveRegistrationNotificationState('u1', {
      items: [{ key: 'req:s1', kind: 'solo', requestId: 's1', categoryId: TID, rootId: TID, message: 'New solo player: Anna', createdAt: NOW, read: false }],
      watermarks: {}, browserEnabled: false,
    });
    useRegistrationNotificationStore.setState({ uid: null, items: [], watermarks: {}, browserEnabled: false });
    const Wrapper = authWrapper(role);
    render(
      <MemoryRouter initialEntries={[`/tournament/${TID}/dashboard`]}>
        <Wrapper>
          <Routes><Route path="/tournament/:id/*" element={<NotificationBell />} /></Routes>
        </Wrapper>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getAllByRole('button')[0]);
    expect(screen.queryAllByTestId('registration-notification')).toHaveLength(0);
  });

  describe('contacts CSV', () => {
    const pairs = [pair('a', { teamName: 'Alpha', paymentStatus: 'paid', paymentConfirmed: true })];
    function exportCsvAs(role: UserRole): string {
      const download = vi.spyOn(contactsExport, 'downloadTextFile').mockImplementation(() => undefined);
      const Wrapper = authWrapper(role);
      render(
        <Wrapper>
          <ContactAllActions pairs={pairs} categoryLabelOf={() => 'Cat'} scopeLabel="tournament" eventName="Spring Cup" />
        </Wrapper>,
      );
      fireEvent.click(screen.getByRole('button', { name: /Export contacts CSV/ }));
      expect(download).toHaveBeenCalledTimes(1);
      return download.mock.calls[0][1] as string;
    }

    it.each(PAYMENT_ROLES)('%s gets the payment column', (role) => {
      const csv = exportCsvAs(role);
      expect(csv.split('\r\n')[0]).toMatch(/payment/i);
    });
    it.each(NO_PAYMENT_ROLES)('%s gets a CSV without it', (role) => {
      const csv = exportCsvAs(role);
      expect(csv.split('\r\n')[0]).not.toMatch(/payment/i);
      expect(csv).not.toMatch(/\bpaid\b/i);
    });
  });
});

// ---------------------------------------------------------------------------------------------
// Registration strip, Settings, Announcements, Live
// ---------------------------------------------------------------------------------------------

describe('RegistrationStatusStrip', () => {
  it.each(ALL_ROLES)('Teams, %s: strip is shown, the Edit link only for owner/admin', (role) => {
    seed('prep');
    renderTeams(role);
    expect(screen.getByText(/new sign-ups added automatically/)).toBeTruthy();
    const edit = screen.queryByRole('link', { name: 'Edit' });
    if (role === 'owner' || role === 'admin') {
      expect(edit?.getAttribute('href')).toBe(`/tournament/${TID}/setup?section=registration`);
    } else {
      expect(edit).toBeNull();
    }
  });

  it('editors never get the registration window or content editors on Teams', () => {
    seed('prep');
    renderTeams('editor');
    expect(screen.queryByText('Registration window')).toBeNull();
    expect(screen.queryByLabelText(/Registration closes/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /Save window/ })).toBeNull();
    expect(screen.queryByText(/Set registration window/i)).toBeNull();
  });
});

describe('Settings access', () => {
  const renderSetup = (role: UserRole) => renderWithRole(role, <TournamentSetupPage />, `/tournament/${TID}/setup`, '/tournament/:id/setup');

  it.each(['owner', 'admin'] as UserRole[])('%s opens Settings', (role) => {
    seed('prep');
    renderSetup(role);
    expect(screen.getByRole('heading', { level: 2, name: 'Settings' })).toBeTruthy();
    expect(screen.queryByText('Access Denied')).toBeNull();
    // Registration lives here and only here
    expect(screen.getByText('Registration window')).toBeTruthy();
  });

  it.each(['editor', 'scorekeeper', 'viewer'] as UserRole[])('%s gets Access Denied and no editors', (role) => {
    seed('prep');
    renderSetup(role);
    expect(screen.getByText('Access Denied')).toBeTruthy();
    expect(screen.queryByText('Registration window')).toBeNull();
    expect(screen.queryByRole('button', { name: /Save settings/i })).toBeNull();
  });
});

describe('Announcements', () => {
  beforeEach(() => {
    seed('play-locked');
    useAnnouncementStore.setState({
      announcements: { a1: { id: 'a1', tournamentId: TID, message: 'Doors open at 08:30', authorId: 'x', authorName: 'Org', createdAt: NOW, isPinned: false } },
    });
  });
  const renderAnnouncements = (role: UserRole) => renderWithRole(role, <AnnouncementsPage />, `/tournament/${TID}/announcements`, '/tournament/:id/announcements');

  it.each(ALL_ROLES)('%s: the list is readable; the composer, pin and delete only for owner/admin/editor', (role) => {
    renderAnnouncements(role);
    expect(screen.getByText('Doors open at 08:30')).toBeTruthy();
    const canPost = ANNOUNCE_ROLES.includes(role);
    expect(!!screen.queryByRole('button', { name: /^Post/ }), 'Post').toBe(canPost);
    expect(!!screen.queryByRole('button', { name: /Delete announcement/ }), 'Delete').toBe(canPost);
    expect(!!screen.queryByRole('button', { name: /Pin announcement/ }), 'Pin').toBe(canPost);
  });
});

describe('Today on game day: scoring versus managing', () => {
  it.each(ALL_ROLES)('%s', (role) => {
    seed('play-locked');
    renderToday(role);
    const canScore = role !== 'viewer';
    expect(!!screen.queryByRole('link', { name: 'Continue scoring' }), 'Continue scoring').toBe(canScore);
    expect(!!screen.queryByRole('link', { name: 'View match' }), 'View match').toBe(!canScore);
    expect(!!screen.queryByRole('link', { name: /Announce/ }), 'Announce').toBe(ANNOUNCE_ROLES.includes(role));
    expect(!!screen.queryByRole('link', { name: /Walkover/ }), 'Walkover').toBe(ANNOUNCE_ROLES.includes(role));
    expect(!!screen.queryByRole('link', { name: /^Share$/ }), 'Share').toBe(ANNOUNCE_ROLES.includes(role));
  });
});

describe('Live: scorekeeper can score but not manage', () => {
  const renderLive = (role: UserRole, search = '') => renderWithRole(role, <LiveOperationsPage />, `/tournament/${TID}/operations${search}`, '/tournament/:id/operations');

  it.each(ALL_ROLES)('%s', (role) => {
    seed('play-locked');
    renderLive(role);
    const canScore = role !== 'viewer';
    const canManage = ANNOUNCE_ROLES.includes(role);
    expect(screen.getByRole('heading', { level: 2, name: 'Live' })).toBeTruthy();
    expect(!!screen.queryByRole('button', { name: /Continue scoring/ }), 'Continue scoring').toBe(canScore);
    expect(!!screen.queryByRole('button', { name: /View match/ }), 'View match').toBe(!canScore);
    expect(!!screen.queryByRole('button', { name: /Walkover \/ withdraw/ }), 'walkover').toBe(canManage);
  });

  it.each(['scorekeeper', 'viewer'] as UserRole[])('%s: ?action=withdraw does not open the sheet', (role) => {
    seed('play-locked');
    renderLive(role, '?action=withdraw');
    expect(screen.queryByRole('dialog', { name: /Walkover/ })).toBeNull();
  });
});
