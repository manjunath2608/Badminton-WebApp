import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WeeklyCalendarButton } from './WeeklyCalendarButton';
import * as invites from '../utils/calendarInvite';

const session = {
  startsAt: '2026-07-12T10:00',
  duration: '90 mins',
  venue: 'Frescati',
  courts: '6,7',
  players: '',
  notes: '',
  cancelled: false,
  revision: 1,
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('offers a session subscription and prefilled one-time events on desktop', () => {
  const download = vi
    .spyOn(invites, 'downloadIcs')
    .mockImplementation(() => {});
  render(<WeeklyCalendarButton session={session} id="sheet-4" wide />);
  fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
  expect(download).not.toHaveBeenCalled();
  expect(
    screen
      .getByRole('link', { name: /default calendar app/ })
      .getAttribute('href'),
  ).toBe('webcal://' + location.host + '/api/weekly-calendar/sheet-4.ics');
  const google = new URL(
    screen.getByRole('link', { name: /Google Calendar/ }).getAttribute('href')!,
  );
  expect(google.searchParams.get('dates')).toBe(
    '20260712T080000Z/20260712T093000Z',
  );
  const outlook = new URL(
    screen.getByRole('link', { name: /Outlook/ }).getAttribute('href')!,
  );
  expect(outlook.searchParams.get('body')).toBe('Courts 6,7');
  fireEvent.click(
    screen.getByRole('button', { name: /Download calendar file/ }),
  );
  expect(download.mock.calls[0][1]).toContain('DTSTART:20260712T080000Z');
});

it('keeps the existing single-tap iPhone invite flow', () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (iPhone)',
  );
  const download = vi
    .spyOn(invites, 'downloadIcs')
    .mockImplementation(() => {});
  render(<WeeklyCalendarButton session={session} id="sheet-4" wide={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'Add to calendar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(download).toHaveBeenCalledOnce();
});
