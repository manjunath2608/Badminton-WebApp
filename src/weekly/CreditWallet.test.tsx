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
  const pick = screen.getByRole('combobox', { name: 'Session' });
  expect(within(pick).getAllByRole('option')).toHaveLength(3);
  fireEvent.change(pick, { target: { value: 'two' } });
  fireEvent.click(screen.getByRole('button', { name: /Use 100.*for session/ }));
  await screen.findByText(/100.*used for.*Sollentuna/);
  expect(screen.getByRole('button', { name: /Ada.*150/ })).toBeTruthy();
  expect(within(pick).queryByRole('option', { name: /Sollentuna/ })).toBeNull();
  expect(within(pick).getByRole('option', { name: /Frescati/ })).toBeTruthy();
  expect(screen.getAllByText('Session paid with credit')).toHaveLength(1);
});
