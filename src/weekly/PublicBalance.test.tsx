import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { PublicBalance } from './PublicBalance';

let deliver: ((value: unknown) => void) | undefined;
vi.mock('../lib/firebase', () => ({ getFirebaseDatabase: () => ({}) }));
vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => path,
  onValue: (_path: string, next: (snapshot: { val(): unknown }) => void) => {
    deliver = value => next({ val: () => value });
    return () => { deliver = undefined; };
  },
}));
afterEach(() => { cleanup(); deliver = undefined; });

it('explains prepaid balances and clears a no-match search', () => {
  render(<PublicBalance />);
  act(() => deliver?.({ rk: { name: 'RK', amount: 20000 } }));
  expect(screen.getByText(/Players not listed have 0 kr prepaid/)).toBeTruthy();
  expect(screen.getByText(/Session fees are deducted from your prepaid balance/)).toBeTruthy();
  expect(screen.getByText(/pay the organizer/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Find a player’s balance'), { target: { value: 'zzz' } });
  expect(screen.getByText(/No matching players with credit/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
  expect(screen.getByText('RK')).toBeTruthy();
});
