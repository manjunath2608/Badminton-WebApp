import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WeeklyPermissions } from './WeeklyPermissions';
import type { AppUser } from '../types/auth';

const save = vi.hoisted(() => vi.fn());
vi.mock('../lib/firebase', () => {
  const db = {};
  return { getFirebaseDatabase: () => db };
});
vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => path,
  onValue: (_path: string, receive: (value: unknown) => void) => {
    receive({ val: () => ({ defaults: { payments: false }, admins: { a: { shuttles: false } } }) });
    return () => {};
  },
  update: save,
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('edits defaults, resets an individual exception, and saves only changed switches across views', async () => {
  render(<WeeklyPermissions users={[
    { uid: 'a', displayName: 'Ada', role: 'admin' },
    { uid: 'b', displayName: 'Bo', role: 'owner' },
  ] as AppUser[]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Weekly permissions' }));
  expect(screen.queryByRole('option', { name: 'Bo' })).toBeNull();
  const scope = screen.getByRole('combobox');
  const checkbox = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
  fireEvent.click(checkbox('Statistics'));
  fireEvent.change(scope, { target: { value: 'admins/a' } });
  expect(checkbox('Statistics').checked).toBe(false);
  expect(checkbox('Shuttles').checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Use default for Shuttles' }));
  expect(checkbox('Shuttles').checked).toBe(true);
  fireEvent.click(checkbox('Payments & balances'));
  fireEvent.change(scope, { target: { value: 'public' } });
  fireEvent.click(checkbox('Entrance codes'));
  expect(save).not.toHaveBeenCalled();
  save.mockRejectedValueOnce(new Error('failed'));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByRole('alert');
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await screen.findByText('Permissions saved');
  expect(save).toHaveBeenLastCalledWith('weeklyAccess', {
    'defaults/statistics': false, 'admins/a/shuttles': null, 'admins/a/payments': true, 'public/codes': false,
  });
});
