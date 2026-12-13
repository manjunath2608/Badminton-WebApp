import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CancellationTracker } from './CancellationTracker';
import { cancellationsByPlayer, cancellationWindow, noticePeriod } from './cancellations';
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

  it('clamps month ends and uses Stockholm midnight even across daylight saving changes', () => {
    const now = Date.parse('2024-05-30T22:15:00Z');
    expect(cancellationWindow(now, 3).from).toBe(Date.parse('2024-02-28T23:00:00Z'));
    expect(cancellationWindow(now, 6).from).toBe(Date.parse('2023-11-29T23:00:00Z'));
  });

  it('filters totals and individual histories by cancellation date, including both cutoff dates', () => {
    const now = Date.parse('2027-03-28T08:00:00Z');
    const three = Date.parse('2026-12-27T23:00:00Z');
    const six = Date.parse('2026-09-27T22:00:00Z');
    const entries: Ledger['history'] = {
      tomorrow: { ...base, cancelReason: 'player', cancelledAt: Date.parse('2027-03-28T22:00:00Z') },
      recent: { ...base, cancelReason: 'player', cancelledAt: three },
      older: { ...base, cancelReason: 'admin', cancelledAt: three - 1 },
      other: { ...base, name: 'Bo', cancelReason: 'player', cancelledAt: six },
      expired: { ...base, name: 'Cal', cancelReason: 'player', cancelledAt: six - 1 },
    };
    render(<CancellationTracker ledger={{ history: entries }} error="" now={now} />);
    expect(screen.getByRole('button', { name: 'Last 3 months 1', pressed: true })).toBeTruthy();
    expect(screen.queryByText('Bo')).toBeNull();
    expect(screen.getByText('1 user · 0 late · 0 admin')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Last 6 months 3' }));
    expect(screen.getByText('Bo')).toBeTruthy();
    expect(screen.queryByText('Cal')).toBeNull();
    expect(screen.getByText('1 user · 0 late · 1 admin')).toBeTruthy();
    fireEvent.click(screen.getByText('Ada'));
    expect(screen.getByText('Admin cancellation · 24h or more')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Last 3 months 1' }));
    expect(screen.queryByText('Admin cancellation · 24h or more')).toBeNull();
  });

  it('keeps admin removals and old unclassified receipts out of a player’s late count and shows the session history', () => {
    expect(cancellationsByPlayer(history)).toHaveLength(1);
    expect(cancellationsByPlayer(history)[0]).toMatchObject({ player: 2, latePlayer: 1, admin: 1 });
    render(<CancellationTracker now={start} ledger={{ history }} error="" />);
    fireEvent.click(screen.getByText('Ada'));
    const list = within(screen.getByRole('list', { name: 'Cancellations by player' }));
    expect(list.getByText('2 user · 1 late · 1 admin')).toBeTruthy();
    expect(list.getByText('User cancellation · 24h or more')).toBeTruthy();
    expect(list.getByText('Admin cancellation · Under 24h')).toBeTruthy();
    expect(list.getByText('User cancellation · At or after start')).toBeTruthy();
  });
});
