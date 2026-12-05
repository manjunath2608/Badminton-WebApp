import '@testing-library/jest-dom/vitest';
import type { User } from 'firebase/auth';
import { getAllUsers } from '../stores/authStore';
import { AuthContext } from '../components/AuthContext';
import { authValueForRole, appUserWithRole } from '../test/authHarness';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { recordSiteVisit } from '../utils/siteVisits';
import { SiteVisitors } from './SiteVisitors';

vi.mock('../utils/siteVisits', () => ({ recordSiteVisit: vi.fn() }));

vi.mock('../stores/authStore', () => ({ getAllUsers: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

function renderAdminMetrics() {
  const auth = authValueForRole('admin', {
    user: { uid: 'admin', getIdToken: async () => 'admin-token' } as User,
  });
  return render(<AuthContext.Provider value={auth}><SiteVisitors workspace /></AuthContext.Provider>);
}

it('shows an unavailable state after a failed write and recovers on refresh', async () => {
  vi.mocked(recordSiteVisit)
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true);
  const read = vi
    .fn()
    .mockResolvedValue(Response.json({ day: 2, week: 5, month: 8 }));
  vi.stubGlobal('fetch', read);
  renderAdminMetrics();

  expect(await screen.findByRole('status')).toHaveTextContent(
    'temporarily unavailable',
  );
  expect(screen.queryByText('0')).toBeNull();
  expect(read).not.toHaveBeenCalled();

  fireEvent(document, new Event('visibilitychange'));
  await waitFor(() =>
    expect(
      screen.getAllByRole('definition').map((el) => el.textContent?.trim()),
    ).toEqual(['2', '5', '8']),
  );
  expect(screen.queryByRole('status')).toBeNull();
});

it('still reads totals when visit recording is skipped for privacy', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ day: 0, week: 2, month: 3 })),
  );
  renderAdminMetrics();
  expect(await screen.findByText('0')).toBeVisible();
  expect(fetch).toHaveBeenCalledWith('/api/site-visits', expect.objectContaining({
    headers: { Authorization: 'Bearer admin-token' },
  }));
  expect(screen.queryByRole('status')).toBeNull();
});

it('opens organizer details for the chosen total, reconciles older counts and shows actual account login times to owners', async () => {
  const at = new Date(Date.now() - 1000).toISOString();
  vi.mocked(getAllUsers).mockResolvedValue([
    { ...appUserWithRole('viewer'), displayName: 'Ada', lastLoginAt: at },
  ]);
  const read = vi
    .fn()
    .mockImplementation(async (url: string) =>
      url.endsWith('?period=month')
        ? Response.json({
            period: 'month',
            start: at.slice(0, 7),
            total: 3,
            visitors: [{ at, city: 'Solna', country: 'SE' }, { at }],
          })
        : Response.json({ day: 1, week: 2, month: 3 }),
    );
  vi.stubGlobal('fetch', read);
  const auth = authValueForRole('owner', {
    user: { uid: 'owner', getIdToken: async () => 'token' } as User,
  });
  const { rerender } = render(
    <AuthContext.Provider value={auth}>
      <SiteVisitors />
    </AuthContext.Provider>,
  );
  expect(screen.queryByLabelText('Site visitors')).toBeNull();
  expect(read).not.toHaveBeenCalled();
  rerender(
    <AuthContext.Provider value={auth}>
      <SiteVisitors workspace />
    </AuthContext.Provider>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /This month/ }));
  expect(await screen.findByText('Solna, Sweden')).toBeVisible();
  expect(screen.getByText('Location unavailable')).toBeVisible();
  expect(screen.getByText(/1 counted before/)).toBeVisible();
  expect(await screen.findByText('Ada')).toBeVisible();
  expect(read).toHaveBeenCalledWith(
    '/api/site-visits?period=month',
    expect.objectContaining({ headers: { Authorization: 'Bearer token' } }),
  );
});
