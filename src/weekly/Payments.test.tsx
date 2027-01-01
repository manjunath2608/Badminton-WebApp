import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { clubStats, playerKey } from './club';
import { Payments } from './Payments';
import type { Ledger } from './finance';

const game = {
  startsAt: '2026-11-29T10:00',
  duration: '2hrs',
  venue: 'Frescati',
  courts: '1',
  players: 'Ada, Bo',
  notes: '',
  cancelled: false,
  revision: 1,
};
const sessions = {
  one: game,
  two: { ...game, startsAt: '2026-12-04T18:00', venue: 'Sollentuna' },
  three: { ...game, cancelled: true },
  four: { ...game, archived: true },
  'sheet-five': { ...game, players: 'Unknown' },
};
const ledger: Ledger = {
  credits: { d: { name: 'Bo', amount: 50000, note: '', at: 1 } },
  payments: {
    one: { [playerKey('Former')]: { name: 'Former', amount: 10000, status: 'paid', method: 'external' }, [playerKey('Ada')]: { name: 'Ada', amount: 10000, status: 'paid', method: 'external', at: Date.parse('2026-11-28T12:00Z') } },
    two: { [playerKey('Bo')]: { name: 'Bo', amount: 8000, status: 'paid', method: 'prepaid', at: Date.parse('2026-11-30T16:00Z') } },
    three: { [playerKey('Ada')]: { name: 'Ada', status: 'unpaid', method: 'external' } },
    four: { [playerKey('Chris')]: { name: 'Chris', status: 'paid', method: 'sheet' } },
  },
  history: {
    reversal: { sessionId: 'three', name: 'Ada', amount: 10000, action: 'reversal', method: 'external', at: 1 },
  },
};

function open(openSession = false) {
  const book = { ledger, change: vi.fn(), error: '', waitingForLedger: false, removePlayer: vi.fn(), retry: vi.fn(async () => {}) };
  render(<Payments initialId="one" openSession={openSession} sessions={sessions} stats={clubStats(sessions, {})} book={book} />);
  return book;
}

it('defaults to prepaid on the left, and scopes session amounts to the picker', () => {
  open();
  const [wallet, session] = within(screen.getByRole('group', { name: 'Payment view' })).getAllByRole('button');
  expect(wallet.textContent).toBe('Prepaid balances');
  expect(wallet.getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByText(/Total prepaid credit/).textContent).toMatch(/420\s*kr/);
  fireEvent.click(session);
  expect(screen.getByText(/1 paid/).textContent).toMatch(/100\s*kr/);
  expect(screen.getByText(/1 unpaid/).textContent).toMatch(/100\s*kr due/);
  fireEvent.click(screen.getByRole('button', { name: 'Show excluded' }));
  expect(screen.getByText('Former')).toBeTruthy();
  expect(screen.queryByText('Ada')).toBeNull();
});

it('preserves the explicit schedule shortcut into that session', () => {
  open(true);
  expect(screen.getByRole('button', { name: 'Session payments' }).getAttribute('aria-pressed')).toBe('true');
  expect(screen.getByRole('button', { name: /29 Nov 2026.*Frescati/ })).toBeTruthy();
});

it('breaks down settled fees by session month, venue, method and player and links to the exact session', () => {
  const book = open();
  fireEvent.click(screen.getByRole('button', { name: 'Payment report' }));
  const report = within(screen.getByRole('dialog', { name: 'Payment report' }));
  const total = () => report.getByRole('status').textContent;
  expect(total()).toMatch(/180\s*kr/);
  expect(total()).toContain('2 paid fees');
  expect(report.queryByText('Chris')).toBeNull();
  fireEvent.click(report.getByRole('button', { name: /^Prepaid credit 80/ }));
  expect(total()).toMatch(/80\s*kr/);
  fireEvent.click(report.getByRole('button', { name: 'Clear filters' }));
  fireEvent.change(report.getByLabelText('Venue'), { target: { value: 'Frescati' } });
  expect(total()).toMatch(/100\s*kr/);
  fireEvent.change(report.getByLabelText('Payment method'), { target: { value: 'external' } });
  expect(total()).toContain('1 paid fee');
  fireEvent.change(report.getByRole('searchbox'), { target: { value: 'bo' } });
  expect(report.getByText('No matching fees.')).toBeTruthy();
  fireEvent.click(report.getByRole('button', { name: 'Clear filters' }));
  fireEvent.change(report.getByLabelText('Session month'), { target: { value: '2026-12' } });
  expect(total()).toMatch(/80\s*kr/);
  expect(report.getByText(/Prepaid credit · Recorded 30 Nov 2026.*17:00/)).toBeTruthy();
  fireEvent.click(report.getByRole('button', { name: /Bo.*Sollentuna/ }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: /4 Dec 2026.*Sollentuna/ })).toBeTruthy();
  expect(book.change).not.toHaveBeenCalled();
});

it('excludes cancelled, archived and unverified fees from outstanding and ignores the hidden payment method', () => {
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Payment report' }));
  const report = within(screen.getByRole('dialog'));
  fireEvent.change(report.getByLabelText('Payment method'), { target: { value: 'prepaid' } });
  fireEvent.click(report.getByRole('button', { name: 'Outstanding' }));
  expect(report.getByRole('status').textContent).toMatch(/200\s*kr/);
  expect(report.getAllByRole('listitem')).toHaveLength(2);
  expect(report.queryByLabelText('Payment method')).toBeNull();
});
