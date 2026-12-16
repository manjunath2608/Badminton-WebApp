import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Statistics } from './SessionInsightsPanel';
import type { Session } from './schedule';

vi.mock('./SiteVisitors', () => ({ SiteVisitors: () => null }));
afterEach(cleanup);
const game: Session = {
  startsAt: '2026-11-27T18:00',
  venue: 'Frescati',
  courts: '6',
  players: 'Ada, Bo, Ada',
  waitlist: 'Cara, bo',
  duration: '2hrs',
  notes: '',
  cancelled: false,
  revision: 1,
};
const sessions = {
  a: game,
  b: {
    ...game,
    startsAt: '2026-11-29T10:00',
    venue: 'Sollentuna',
    players: 'ada, Dee',
    waitlist: 'Cara',
  },
};
const now = Date.parse('2026-12-02T12:00Z');

it('ranks active players, shows their sessions, and changes threshold independently of overview filters', () => {
  render(<Statistics sessions={sessions} now={now} />);
  fireEvent.click(screen.getByRole('button', { name: 'Upcoming' }));
  fireEvent.click(screen.getByRole('button', { name: 'Active players' }));
  const list = within(
    screen.getByRole('list', { name: 'Player session counts' }),
  );
  expect(list.getByText('Ada')).toBeTruthy();
  expect(list.queryByText('Cara')).toBeNull();
  fireEvent.click(list.getByText('Ada'));
  expect(
    list.getByRole('list', { name: 'Sessions for Ada' }).children,
  ).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: '4+ sessions' }));
  expect(screen.getByText(/No players reached/)).toBeTruthy();
});

it('opens the actual roster, waitlist and frequency members for the selected chart', () => {
  render(<Statistics sessions={sessions} now={now} />);
  const open = (name: RegExp) => {
    fireEvent.click(screen.getByRole('button', { name }));
    return within(screen.getByRole('dialog'));
  };
  const close = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  expect(open(/^Waitlist entries/).getByText('Cara')).toBeTruthy();
  close();
  const bucket = open(/2–3 sessions/);
  expect(bucket.getByText('Ada')).toBeTruthy();
  expect(bucket.queryByText('Bo')).toBeNull();
  close();
  const venue = open(/^Frescati/);
  expect(venue.getByText('Ada, Bo')).toBeTruthy();
  expect(venue.getByText('Cara')).toBeTruthy();
  close();
  const week = open(/Week of 23 Nov/);
  expect(week.getByText('4 roster entries · 2 waitlist entries')).toBeTruthy();
  expect(week.getAllByRole('heading', { level: 3 })).toHaveLength(2);
});

it('uses the chosen calendar window and keeps the active threshold when switching periods', () => {
  const history = {
    ...sessions,
    one: { ...game, startsAt: '2026-09-03T10:00' },
    two: { ...game, startsAt: '2026-06-03T10:00' },
    three: { ...game, startsAt: '2025-12-03T10:00' },
  };
  render(<Statistics sessions={history} now={now} />);
  const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  choose('Active players');
  expect(screen.getByRole('status').textContent).toMatch(/1 active player · 2 completed/);
  choose('3 months');
  expect(screen.getByRole('status').textContent).toMatch(/2 active players · 3 completed/);
  choose('4+ sessions');
  expect(screen.queryByText('Ada')).toBeNull();
  choose('6 months');
  expect(screen.getByRole('status').textContent).toMatch(/1 active player · 4 completed/);
  choose('12 months');
  expect(screen.getByRole('status').textContent).toMatch(/2 active players · 5 completed/);
  expect(screen.getByText('Bo')).toBeTruthy();
  choose('4 weeks');
  expect(screen.getByText(/No players reached/)).toBeTruthy();
});
