import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CancellationTracker } from './CancellationTracker';
import { cancellationsByPlayer, noticePeriod } from './cancellations';
import { rosterRemovalPatch } from './rosterRemoval';
import type { Ledger } from './finance';

const session = { startsAt: '2027-03-28T10:00', duration: '2hrs', venue: 'Frescati', courts: '6', players: 'Ada', notes: '', cancelled: false, revision: 1 };
const start = Date.parse('2027-03-28T08:00:00Z');
const day = 86400000;
const base = { sessionId: 's', name: 'Ada', method: 'external', amount: 0, at: start, action: 'unpaid', removal: 'unpaid', sessionStart: start, venue: session.venue } as const;
const history: Ledger['history'] = {
  first: { ...base, cancelReason: 'player', cancelledAt: start - day },
  second: { ...base, name: ' ADA ', cancelReason: 'admin', cancelledAt: start - 1000 },
  third: { ...base, cancelReason: 'player', cancelledAt: start },
  old: { ...base }, reversal: { ...base, removal: undefined, action: 'reversal' },
};

describe('booking cancellation tracking', () => {
  it('uses elapsed time across Stockholm’s spring clock change and includes exactly 24 hours as early', () => {
    const request = { session, waiting: false, name: 'Ada', refundAmount: 0 };
    const patch = rosterRemovalPatch('s', { ...request, cancellation: { reason: 'player', reportedAt: start - day } }, 'unpaid', 'receipt', start);
    expect(patch['weeklyMoney/ledger/history/receipt']).toMatchObject({ sessionStart: start, cancelledAt: start - day, cancelReason: 'player' });
    expect(noticePeriod(start, start - day)).toBe('early');
    expect(noticePeriod(start, start - day + 1)).toBe('late');
    expect(() => rosterRemovalPatch('s', request, 'unpaid', 'receipt', start)).toThrow('reason');
    expect(() => rosterRemovalPatch('s', { ...request, cancellation: { reason: 'admin', reportedAt: start + 1 } }, 'unpaid', 'receipt', start)).toThrow('past');
    const wait = rosterRemovalPatch('s', { ...request, session: { ...session, players: '', waitlist: 'Ada' }, waiting: true }, 'unpaid', 'receipt', start);
    expect(wait['weeklyMoney/ledger/history/receipt']).not.toHaveProperty('cancelReason');
  });

  it('keeps admin removals and old unclassified receipts out of a player’s late count and shows the session history', () => {
    expect(cancellationsByPlayer(history)).toHaveLength(1);
    expect(cancellationsByPlayer(history)[0]).toMatchObject({ player: 2, latePlayer: 1, admin: 1 });
    render(<CancellationTracker ledger={{ history }} error="" />);
    fireEvent.click(screen.getByText('Ada'));
    const list = within(screen.getByRole('list', { name: 'Cancellations by player' }));
    expect(list.getByText('2 user · 1 late · 1 admin')).toBeTruthy();
    expect(list.getByText('User cancellation · 24h or more')).toBeTruthy();
    expect(list.getByText('Admin cancellation · Under 24h')).toBeTruthy();
    expect(list.getByText('User cancellation · At or after start')).toBeTruthy();
  });
});
