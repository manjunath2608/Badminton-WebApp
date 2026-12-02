import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { recordSiteVisit } from '../utils/siteVisits';
import { SiteVisitors } from './SiteVisitors';

vi.mock('../utils/siteVisits', () => ({ recordSiteVisit: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it('shows an unavailable state after a failed write and recovers on refresh', async () => {
  vi.mocked(recordSiteVisit).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const read = vi.fn().mockResolvedValue(Response.json({ day: 2, week: 5, month: 8 }));
  vi.stubGlobal('fetch', read);
  render(<SiteVisitors />);

  expect(await screen.findByRole('status')).toHaveTextContent('temporarily unavailable');
  expect(screen.queryByText('0')).toBeNull();
  expect(read).not.toHaveBeenCalled();

  fireEvent(document, new Event('visibilitychange'));
  await waitFor(() => expect(screen.getAllByRole('definition').map(el => el.textContent)).toEqual(['2', '5', '8']));
  expect(screen.queryByRole('status')).toBeNull();
});

it('still reads totals when visit recording is skipped for privacy', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ day: 0, week: 2, month: 3 })));
  render(<SiteVisitors />);
  expect(await screen.findByText('0')).toBeVisible();
  expect(screen.queryByRole('status')).toBeNull();
});
