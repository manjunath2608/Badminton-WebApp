import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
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
    return () => listeners.delete(path);
  },
}));
vi.mock('../../components/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'test' }, appUser: { uid: 'test', role: 'admin' } }),
}));
const board = { sessions: { next: { startsAt: '2099-01-01T10:00', players: 'Ada', venue: 'Frescati',
  duration: '2hrs', courts: '6', cancelled: false, revision: 1, notes: '' } } };
const statuses = { next: { [playerKey('Ada')]: 'paid' } };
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
afterEach(cleanup);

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
