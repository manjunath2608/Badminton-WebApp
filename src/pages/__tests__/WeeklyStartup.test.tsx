import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import type { User } from 'firebase/auth';
import { managerStart, readLandingProfile } from '../../weekly/weeklyStart';
import { WeeklyPage } from '../WeeklyPage';
import { playerKey } from '../../weekly/club';

type Snapshot = { exists(): boolean; val(): unknown; child(key: string): Snapshot };
const listeners = new Map<string, { next: (value: Snapshot) => void; fail: () => void }>();
vi.mock('../../lib/firebase', () => {
  const db = { app: { options: { databaseURL: 'test-db' } } };
  return { getFirebaseDatabase: () => db, getFirebaseAuth: () => null };
});
vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => path,
  onValue: (path: string, next: (value: Snapshot) => void, fail: () => void) => {
    listeners.set(path, { next, fail });
    if (path.startsWith('weeklyAccess/')) next(snapshot(null));
    return () => listeners.delete(path);
  },
}));
const admin = { uid: 'test', getIdToken: async () => 'fake-token' } as User;
vi.mock('../../components/AuthContext', () => ({
  useAuth: () => ({ user: admin, appUser: { uid: 'test', role: 'admin' } }),
}));
const board = { sessions: { next: { startsAt: '2099-01-01T10:00', players: 'Ada', venue: 'Frescati',
  duration: '2hrs', courts: '6', cancelled: false, revision: 1, notes: '' } } };
const statuses = { next: { [playerKey('Ada')]: 'paid' as const } };
function snapshot(value: unknown): Snapshot {
  return { exists: () => value != null, val: () => value,
    child: key => snapshot((value as Record<string, unknown> | null)?.[key]) };
}
function deliver(path: string, data: unknown) {
  act(() => listeners.get(path)!.next(snapshot(data)));
}
function expectLoading() {
  expect(screen.getByText('Loading Shuttle Smashers…')).toBeTruthy();
  expect(screen.queryByText('Ada')).toBeNull();
  expect(screen.queryByText('Unverified')).toBeNull();
}
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete window.weeklyStart;
});

it('holds an admin roster until the statuses, private ledger and venue details arrive', () => {
  render(<MemoryRouter><WeeklyPage workspace /></MemoryRouter>);
  deliver('weeklyClub', board);
  expectLoading();
  deliver('weeklyMoney/statuses', statuses);
  expectLoading();
  deliver('weeklyMoney', { ledger: {} });
  expectLoading();
  deliver('weeklyVenueAccess', {});
  expect(screen.getByRole('article', { name: 'Frescati session' })).toBeTruthy();
  expect(screen.getByText('Confirmed · paid').parentElement?.textContent).toContain('1');
  expect(screen.queryByText('Loading Shuttle Smashers…')).toBeNull();
});

it('opens the group page with a confirmed empty payment map and no private ledger read', () => {
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  expect(listeners.has('weeklyMoney')).toBe(false);
  deliver('weeklyVenueAccess', {});
  deliver('weeklyClub', board);
  expectLoading();
  deliver('weeklyMoney/statuses', {});
  expect(screen.getByRole('article', { name: 'Frescati session' })).toBeTruthy();
  expect(screen.getByText('Unpaid', { selector: 'h4' }).parentElement?.textContent).toContain('Ada');
});

it('offers retry when payment sync fails and keeps the partial roster hidden', () => {
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  deliver('weeklyClub', board);
  deliver('weeklyVenueAccess', {});
  act(() => listeners.get('weeklyMoney/statuses')!.fail());
  expect(screen.getByRole('alert').textContent).toMatch(/Payment statuses/);
  expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  expect(screen.queryByRole('article')).toBeNull();
});

it('subscribes only to the public balance list on demand, updates it and releases it on exit', () => {
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  deliver('weeklyClub', board);
  deliver('weeklyVenueAccess', {});
  deliver('weeklyMoney/statuses', {});
  const path = 'weeklyMoney/balances';
  expect(listeners.has(path)).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Balance' }));
  expect(listeners.has('weeklyMoney')).toBe(false);
  expect(screen.getByText('Loading balances…')).toBeTruthy();
  deliver(path, { a: { name: 'Ada', amount: 12500 }, b: { name: 'Bo', amount: 5000 }, c: { name: 'Cal', amount: 0 } });
  expect(screen.getByText(/125\s*kr/)).toBeTruthy();
  expect(screen.queryByText('Cal')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Set balance' })).toBeNull();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'aDa' } });
  expect(screen.queryByText('Bo')).toBeNull();
  deliver(path, { b: { name: 'Bo', amount: 5000 } });
  expect(screen.queryByText('Ada')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Schedule' }));
  expect(listeners.has(path)).toBe(false);
});

it('shows the complete group response while connecting, then hands off to live data', async () => {
  window.weeklyStart = Promise.resolve({ ...board, access: {}, members: {}, statuses, codes: {} });
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  await screen.findByText('Confirmed · paid');
  expect(screen.getByText('Confirmed · paid').parentElement?.textContent).toContain('Ada');
  expect(listeners.has('weeklyMoney')).toBe(false);
  deliver('weeklyMoney/statuses', {});
  deliver('weeklyClub', board);
  expect(screen.getByText('Confirmed · paid').parentElement?.textContent).toContain('Ada');
  deliver('weeklyVenueAccess', {});
  expect(screen.getByText('Unpaid', { selector: 'h4' }).parentElement?.textContent).toContain('Ada');
  expect(screen.queryByText('Unverified')).toBeNull();
});

it('ignores a late group response after the live connection wins', async () => {
  const data = { ...board, access: {}, members: {}, statuses, codes: {} };
  let finish!: (value: typeof data) => void;
  window.weeklyStart = new Promise(resolve => { finish = resolve; });
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  deliver('weeklyMoney/statuses', {});
  deliver('weeklyClub', board);
  deliver('weeklyVenueAccess', {});
  await act(async () => finish(data));
  expect(screen.getByText('Unpaid', { selector: 'h4' }).parentElement?.textContent).toContain('Ada');
});

it('rejects incomplete group responses and continues waiting for verified data', async () => {
  window.weeklyStart = Promise.resolve({ ...board, access: {}, members: {}, statuses: null!, codes: {} });
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  await act(async () => {});
  expectLoading();
});

it('opens the authenticated workspace with the verified book before the live socket is ready', async () => {
  vi.stubEnv('PROD', true);
  const data = { ...board, access: {}, members: {}, statuses, codes: {}, profile: { uid: 'test', role: 'admin' }, ledger: {} };
  vi.stubGlobal('fetch', async () => Response.json(data));
  await readLandingProfile(admin, new Promise(() => {}));
  render(<MemoryRouter><WeeklyPage workspace /></MemoryRouter>);
  expect(screen.getByText('Confirmed · paid').parentElement?.textContent).toContain('Ada');
  expect(screen.getByRole('button', { name: 'New session' }).hasAttribute('disabled')).toBe(false);
  expect(managerStart(admin)).toBeUndefined();
  expect(listeners.has('weeklyMoney')).toBe(true);
  deliver('weeklyMoney/statuses', {});
  expect(screen.getByText('Unpaid', { selector: 'h4' }).parentElement?.textContent).toContain('Ada');
});

it('revokes public features live and keeps one readable roster without payment labels or levels', () => {
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  deliver('weeklyClub', board);
  deliver('weeklyVenueAccess', { frescati: 'TEST' });
  deliver('weeklyMoney/statuses', statuses);
  fireEvent.click(screen.getByRole('button', { name: 'Balance' }));
  deliver('weeklyAccess/public', { directory: false, balances: false, codes: false, statuses: false });
  deliver('weeklyClub/sessions', board.sessions);
  for (const path of ['weeklyClub', 'weeklyMoney/statuses', 'weeklyVenueAccess', 'weeklyMoney/balances']) {
    expect(listeners.has(path)).toBe(false);
  }
  expect(screen.queryByText(/Confirmed · paid|Unpaid|Unassigned|TEST/)).toBeNull();
  expect(screen.queryByRole('button', { name: /^(Balance|Players)$/ })).toBeNull();
  expect(screen.getByText('Signed up', { selector: 'h4' }).parentElement?.textContent).toContain('Ada');
});

it('applies individual exceptions and drops private data on revocation without losing the roster', () => {
  render(<MemoryRouter><WeeklyPage workspace /></MemoryRouter>);
  deliver('weeklyAccess/defaults', { payments: false, shuttles: false, sessions: false, statistics: false });
  deliver('weeklyAccess/admins/test', { shuttles: true });
  deliver('weeklyClub', board);
  deliver('weeklyVenueAccess', {});
  deliver('weeklyMoney/statuses', statuses);
  deliver('weeklyShuttles', { next: 2 });
  expect(screen.getByRole('button', { name: /Shuttles used/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Payments|New session|Add players|Statistics|Cancel booking/ })).toBeNull();
  expect(listeners.has('weeklyMoney')).toBe(false);
  deliver('weeklyAccess/admins/test', { sessions: true });
  deliver('weeklyClub', board);
  deliver('weeklyVenueAccess', {});
  deliver('weeklyMoney/statuses', statuses);
  expect(screen.getByRole('button', { name: 'Add players' })).toBeTruthy();
  expect(listeners.has('weeklyShuttles')).toBe(false);
  expect(screen.queryByRole('button', { name: /Payments|Cancel booking|Shuttles used/ })).toBeNull();
});

it('gives the public the same schedule as admins, with Past as a filter option', () => {
  const history = { sessions: {
    next: board.sessions.next,
    old: { startsAt: '2020-12-27T10:00', players: 'Ada, Bo', venue: 'Sollentuna',
      duration: '2hrs', courts: '6,7,8', cancelled: false, revision: 1, notes: '' },
    older: { startsAt: '2020-11-29T10:00', players: 'Dee', venue: 'Frescati',
      duration: '2hrs', courts: '6', cancelled: false, revision: 1, notes: '' },
    trashed: { startsAt: '2020-12-20T10:00', players: 'Cal', venue: 'Frescati',
      duration: '2hrs', courts: '6', cancelled: false, revision: 2, notes: '', archived: true },
  } };
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  deliver('weeklyVenueAccess', {});
  deliver('weeklyClub', history);
  deliver('weeklyMoney/statuses', {});
  // No separate public-only past section below the schedule.
  expect(screen.queryByRole('heading', { name: /Past sessions/ })).toBeNull();
  // Upcoming/Past is a visible segmented toggle; no Archived segment or link.
  const toggle = screen.getByRole('group', { name: 'Session dates' });
  expect([...toggle.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Upcoming', 'Past']);
  fireEvent.click(screen.getByRole('button', { name: 'Past' }));
  // Month, venue and search filters all apply in Past mode, like the admin view.
  expect(screen.getByLabelText('Filter past sessions by month')).toBeTruthy();
  expect(screen.getByLabelText('Filter by venue')).toBeTruthy();
  expect(screen.getByRole('button', { name: /Sollentuna/ })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Filter past sessions by month' }));
  fireEvent.click(screen.getByRole('option', { name: /November 2020/ }));
  expect(screen.queryByRole('button', { name: /Sollentuna/ })).toBeNull();
  expect(screen.getAllByText('Dee').length).toBeGreaterThan(0);
  // The archived (trashed) session is not browsable, and no owner controls leak.
  expect(screen.queryByText('Cal')).toBeNull();
  expect(screen.queryByRole('button', { name: /Archived/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /New session|Payments/ })).toBeNull();
});

it('shows the full Players view to the public, view-only', () => {
  const data = { sessions: {
    next: board.sessions.next,
    played: { startsAt: '2020-12-27T10:00', players: 'Ada, Bo', venue: 'Frescati',
      duration: '2hrs', courts: '6,7,8', cancelled: false, revision: 1, notes: '' },
  }, members: {
    a: { name: 'Ada', tier: 'L5' },
    b: { name: 'Bo', tier: 'L3' },
    c: { name: 'Cal', tier: '' },
  } };
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  deliver('weeklyVenueAccess', {});
  deliver('weeklyClub', data);
  deliver('weeklyMoney/statuses', {});
  fireEvent.click(screen.getByRole('button', { name: 'Players' }));
  // Same view as admins: skill-tier donut, session participation, directory.
  expect(screen.getByRole('heading', { name: /Players by skill tier/ })).toBeTruthy();
  expect(screen.getByRole('heading', { name: /Session participation/ })).toBeTruthy();
  expect(screen.getByRole('heading', { name: /Player directory/ })).toBeTruthy();
  expect(screen.getByLabelText('Search players')).toBeTruthy();
  expect(screen.getByLabelText('Filter by skill tier')).toBeTruthy();
  expect(screen.getAllByText('Smashers').length).toBeGreaterThan(0);
  // Admin actions stay gated and Payments stays admin-only.
  expect(screen.queryByRole('button', { name: /New player|Payments/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Change tier for|Remove / })).toBeNull();
});

it('gives the public a Stats tab with attendance, skill tiers and cancellations, but no payment or shuttle details', async () => {
  const recent = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 16);
  const data = { sessions: {
    next: board.sessions.next,
    played: { startsAt: recent, players: 'nishanth, Ada', venue: 'Frescati',
      duration: '2hrs', courts: '6,7,8', cancelled: false, revision: 1, notes: '' },
  }, members: { x: { name: 'nishanth', tier: 'L5' } } };
  render(<MemoryRouter><WeeklyPage /></MemoryRouter>);
  deliver('weeklyVenueAccess', {});
  deliver('weeklyClub', data);
  deliver('weeklyMoney/statuses', {});
  fireEvent.click(screen.getByRole('button', { name: 'Stats' }));
  expect(await screen.findByRole('heading', { name: /Attendance titles/ })).toBeTruthy();
  expect(screen.getByRole('heading', { name: /Players by skill tier/ })).toBeTruthy();
  expect(screen.getAllByText('Smashers').length).toBeGreaterThan(0);
  expect(screen.getAllByText('Nishanth').length).toBeGreaterThan(0);
  expect(screen.getByRole('heading', { name: /Cancellation champions/ })).toBeTruthy();
  deliver('weeklyMoney/cancellations', { a: { name: 'Ada', player: 3, late: 1 } });
  expect(screen.getByText(/3 cancellations/)).toBeTruthy();
  // Session insights overview is public; money/shuttle views stay admin-only.
  expect(screen.getByRole('heading', { name: 'Session insights' })).toBeTruthy();
  for (const label of ['Payments', 'Shuttles', 'Profit', 'Cancellations']) {
    expect(screen.queryByRole('button', { name: label })).toBeNull();
  }
  expect(screen.queryByText(/kr\b|profit|prepaid balance/i)).toBeNull();
});

it('restores tab, range and month from the URL for shared links', () => {
  const history = { sessions: {
    next: board.sessions.next,
    old: { startsAt: '2020-12-27T10:00', players: 'Ada, Bo', venue: 'Sollentuna',
      duration: '2hrs', courts: '6,7,8', cancelled: false, revision: 1, notes: '' },
    older: { startsAt: '2020-11-29T10:00', players: 'Dee', venue: 'Frescati',
      duration: '2hrs', courts: '6', cancelled: false, revision: 1, notes: '' },
  } };
  render(
    <MemoryRouter initialEntries={['/weekly?range=past&month=2020-11']}>
      <WeeklyPage />
    </MemoryRouter>,
  );
  deliver('weeklyVenueAccess', {});
  deliver('weeklyClub', history);
  deliver('weeklyMoney/statuses', {});
  expect(screen.getByRole('button', { name: 'Past' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: 'Filter past sessions by month' }).textContent).toContain('November 2020');
  expect(screen.queryByRole('button', { name: /Sollentuna/ })).toBeNull();
  expect(screen.getAllByText('Dee').length).toBeGreaterThan(0);
});

it('finds a player in Stats with next-title progress and exact tier ranges', async () => {
  const recent = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 16);
  const data = { sessions: {
    next: board.sessions.next,
    played: { startsAt: recent, players: 'nishanth, Ada', venue: 'Frescati',
      duration: '2hrs', courts: '6,7,8', cancelled: false, revision: 1, notes: '' },
  }, members: { x: { name: 'nishanth', tier: 'L5' } } };
  render(
    <MemoryRouter initialEntries={['/weekly?tab=stats']}>
      <WeeklyPage />
    </MemoryRouter>,
  );
  deliver('weeklyVenueAccess', {});
  deliver('weeklyClub', data);
  deliver('weeklyMoney/statuses', {});
  expect(await screen.findByRole('heading', { name: /Attendance titles/ })).toBeTruthy();
  expect(screen.getAllByText('1 session').length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Find me in stats'), { target: { value: ' NISHANTH ' } });
  expect(screen.getAllByText(/1 more to Warming Up/).length).toBeGreaterThan(0);
  expect(document.querySelectorAll('.wk-found-row').length).toBeGreaterThan(0);
});

it('lands legacy range=archived links on Upcoming with no archived section', () => {
  render(
    <MemoryRouter initialEntries={['/weekly?range=archived']}>
      <WeeklyPage />
    </MemoryRouter>,
  );
  deliver('weeklyVenueAccess', {});
  deliver('weeklyClub', board);
  deliver('weeklyMoney/statuses', {});
  const toggle = screen.getByRole('group', { name: 'Session dates' });
  expect([...toggle.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Upcoming', 'Past']);
  expect(screen.getByRole('button', { name: 'Upcoming' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.queryByRole('button', { name: /Archived/ })).toBeNull();
  expect(screen.getByRole('article', { name: 'Frescati session' })).toBeTruthy();
});
