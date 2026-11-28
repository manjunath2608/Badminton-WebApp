import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { clubStats } from './club';
import { CreditWallet } from './CreditWallet';
import { type Ledger } from './finance';

it('lets an owner correct a wallet and spend its credit on only the chosen session', async () => {
  const game = {
    startsAt: '2026-11-29T10:00',
    duration: '2hrs',
    venue: 'Frescati',
    courts: '1',
    players: 'Ada',
    notes: '',
    cancelled: false,
    revision: 1,
  };
  const sessions = {
    one: game,
    two: { ...game, venue: 'Sollentuna' },
    other: { ...game, players: 'Bo' },
  };
  function Desk() {
    const [ledger, setLedger] = useState<Ledger>({
      credits: {
        initial: { name: 'Ada', amount: 30000, at: 1, note: 'Opening' },
      },
    });
    return (
      <CreditWallet
        stats={clubStats(sessions, {})}
        sessions={sessions}
        ledger={ledger}
        change={async (mutate) => setLedger(mutate(ledger))}
      />
    );
  }
  render(<Desk />);
  fireEvent.click(screen.getByRole('button', { name: /Ada/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Set balance' }));
  fireEvent.change(screen.getByLabelText('New available balance (SEK)'), {
    target: { value: '250' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save balance' }));
  await screen.findByText(/Balance set to 250/);
  fireEvent.click(screen.getByRole('button', { name: 'Use for session' }));
  const openPicker = () =>
    fireEvent.click(document.querySelector('.wk-picker-trigger')!);
  openPicker();
  const picker = screen.getByRole('dialog', { name: 'Choose a session' });
  expect(within(picker).getByRole('button', { name: /Frescati/ })).toBeTruthy();
  fireEvent.change(within(picker).getByRole('searchbox'), {
    target: { value: 'Soll' },
  });
  expect(within(picker).queryByRole('button', { name: /Frescati/ })).toBeNull();
  fireEvent.click(within(picker).getByRole('button', { name: /Sollentuna/ }));
  fireEvent.click(screen.getByRole('button', { name: /Use 100.*for session/ }));
  await screen.findByText(/100.*used for.*Sollentuna/);
  expect(screen.getByRole('button', { name: /Ada.*150/ })).toBeTruthy();
  openPicker();
  const remaining = screen.getByRole('dialog', { name: 'Choose a session' });
  expect(
    within(remaining).queryByRole('button', { name: /Sollentuna/ }),
  ).toBeNull();
  expect(
    within(remaining).getByRole('button', { name: /Frescati/ }),
  ).toBeTruthy();
  expect(screen.getAllByText('Session paid with credit')).toHaveLength(1);
});

it('hides an exhausted balance and restores the player to the list after a top-up', async () => {
  function Desk() {
    const [ledger, setLedger] = useState<Ledger>({
      credits: {
        opening: { name: 'Ada', amount: 10000, at: 1, note: 'Opening' },
      },
    });
    return (
      <CreditWallet
        ledger={ledger}
        sessions={{}}
        stats={clubStats({}, {})}
        change={async (mutate) => setLedger(mutate)}
      />
    );
  }
  render(<Desk />);
  const account = screen.getByRole('button', { name: /Ada.*100/ });
  account.focus();
  fireEvent.click(account);
  fireEvent.click(screen.getByRole('button', { name: 'Set balance' }));
  fireEvent.change(screen.getByLabelText('New available balance (SEK)'), {
    target: { value: '0' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save balance' }));
  await screen.findByText(/No prepaid balances to show/);
  expect(screen.queryByRole('button', { name: /Ada.*0/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Close player credit' }));
  const search = screen.getByLabelText('Find or add a player');
  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: 'ada' } });
  fireEvent.click(screen.getByRole('button', { name: 'Open player' }));
  expect(screen.getByRole('heading', { name: 'Ada' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Credit to add (SEK)'), {
    target: { value: '50' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save top-up' }));
  expect(await screen.findByRole('button', { name: /Ada.*50/ })).toBeTruthy();
});
