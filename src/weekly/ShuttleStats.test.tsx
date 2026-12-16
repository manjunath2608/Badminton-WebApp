import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Statistics } from './SessionInsightsPanel';
import type { Session } from './schedule';
import type { ShuttleLog } from './useShuttleLog';

vi.mock('./SiteVisitors', () => ({ SiteVisitors: () => null }));
const rates = vi.hoisted(() => ({
  get: vi.fn(),
  release: vi.fn(),
}));
vi.mock('../lib/firebase', () => ({ getFirebaseDatabase: () => ({}) }));
vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => path,
  onValue: (path: string, listener: (snap: {val(): unknown}) => void) => {
    rates.get(path);
    listener({ val: () => ({ frescatiContract: 15, frescatiOther: 20, sollentuna: 13, tube: 30, perTube: 3, contractCourts: ['1'], contractWindow: { weekday: 3, start: '15:00', end: '17:00' } }) });
    return rates.release;
  },
}));

const session: Session = { venue: 'Frescati', startsAt: '2026-11-01T10:00', courts: '1', duration: '2hrs',
  players: 'Ada', notes: '', revision: 1, cancelled: false };
const sessions = {
  a: session,
  b: { ...session, venue: 'Sollentuna' },
  c: { ...session, startsAt: '2026-11-03T10:00' },
  d: { ...session, cancelled: true },
  next: { ...session, startsAt: '2027-01-01T10:00' },
};
const log: ShuttleLog = { usage: { b: 0, c: 6, d: 10, next: 2 }, error: '', save: vi.fn(async () => {}) };
const now = Date.parse('2026-12-01T10:00Z');
const button = (name: RegExp | string) => screen.getByRole('button', { name });

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('counts known zeroes, leaves missing counts out of averages and lets admins backfill', async () => {
  render(<Statistics workspace sessions={sessions} now={now} shuttles={log} ledger={{}} />);
  expect(screen.queryByRole('button', { name: 'Profit' })).toBeNull();
  fireEvent.click(button('Shuttles'));
  expect(screen.getByText('3.0')).toBeTruthy();
  expect(screen.getByText('2 / 3')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('Missing only'));
  expect(screen.getByRole('list', { name: 'Shuttle counts' }).children).toHaveLength(1);
  fireEvent.click(button(/Shuttles used.*not recorded/));
  const field = screen.getByLabelText(/Individual shuttles/);
  fireEvent.change(field, { target: { value: '1.5' } });
  expect(button('Save count').hasAttribute('disabled')).toBe(true);
  fireEvent.change(field, { target: { value: '3' } });
  fireEvent.click(button('Use one more'));
  fireEvent.click(button('Save count'));
  await waitFor(() => expect(log.save).toHaveBeenCalledWith('a', undefined, 4));
  expect(rates.get).not.toHaveBeenCalled();
});

it('passes the original count for conflict checks and reports failed corrections', async () => {
  const save = vi.fn().mockRejectedValue(Error('Please reopen the count.'));
  render(<Statistics workspace sessions={sessions} now={now} shuttles={{ ...log, save }} ledger={{}} />);
  fireEvent.click(button('Shuttles'));
  fireEvent.click(button(/Shuttles used at Sollentuna/));
  fireEvent.click(button('Clear record'));
  expect((await screen.findByRole('alert')).textContent).toContain('reopen');
  expect(save).toHaveBeenCalledWith('b', 0, null);
  expect(screen.getByRole('dialog')).toBeTruthy();
});

it('subscribes to owner rates only for the profit report and releases them on exit', () => {
  render(<Statistics owner workspace sessions={sessions} now={now} shuttles={log} ledger={{}} />);
  expect(rates.get).not.toHaveBeenCalled();
  fireEvent.click(button('Profit'));
  expect(rates.get).toHaveBeenCalledWith('weeklyOwnerRates');
  expect(screen.getByRole('region', { name: 'Session profit' })).toBeTruthy();
  fireEvent.click(button('Shuttles'));
  expect(rates.release).toHaveBeenCalledTimes(1);
});

it('shows neither operation outside management', () => {
  render(<Statistics sessions={sessions} now={now} />);
  expect(screen.queryByRole('button', { name: 'Shuttles' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Profit' })).toBeNull();
  expect(rates.get).not.toHaveBeenCalled();
});
