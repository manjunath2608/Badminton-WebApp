import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { playerKey } from './club';
import type { Ledger } from './finance';
import { ProfitReport, type CostRates } from './ProfitReport';
import { completedGames, profitGroups, profitTotals } from './sessionProfit';
import type { Session } from './schedule';

const rates: CostRates = {
  frescatiContract: 41, frescatiOther: 53, sollentuna: 71,
  tube: 11, perTube: 3, contractCourts: ['1', '3'],
  contractWindow: { weekday: 5, start: '18:00', end: '20:00' },
};
const now = Date.parse('2031-01-01T12:00Z');
const game: Session = {
  startsAt: '2030-02-01T18:00', venue: 'Frescati', duration: '1h 30min', courts: '1-3, 1',
  players: 'Ada, Bo, Cam', cancelled: false, notes: '', revision: 1,
};
const ledger: Ledger = {
  payments: {
    a: {
      [playerKey('Ada')]: { name: 'Ada', status: 'paid', method: 'external', amount: 15000 },
      [playerKey('Bo')]: { name: 'Bo', status: 'paid', method: 'prepaid', amount: 12000 },
      [playerKey('Cam')]: { name: 'Cam', status: 'unpaid', method: 'external' },
    },
  },
  credits: { credit: { name: 'Bo', amount: 50000, note: 'Deposit', at: now } },
  history: { old: { sessionId: 'a', name: 'Cam', amount: 15000, at: now, method: 'external', action: 'reversal' } },
};
afterEach(cleanup);

it('charges mixed bookings for fractional hours and counts only current paid fees', () => {
  const games = completedGames({ a: game }, ledger, { a: 2 }, rates, now);
  expect(games[0]).toMatchObject({ paid: 27000, prepaid: 12000, unpaid: 1,
    hall: { contractHours: 3, clipHours: 1.5, cost: 20250 } });
  expect(profitTotals(games, rates)).toMatchObject({ courts: 20250, shuttles: 733, profit: 6017 });
});

it('keeps completed archived games and excludes cancelled, ongoing and future games', () => {
  const games = completedGames({
    a: { ...game, archived: true, venue: 'Sollentuna', courts: '2 courts', duration: '90 min' },
    b: { ...game, startsAt: '2031-01-01T12:00' },
    c: { ...game, startsAt: '2031-01-01T14:00' },
    d: { ...game, cancelled: true },
  }, ledger, { a: 0 }, rates, now);
  expect(games.map(g => g.id)).toEqual(['a']);
  expect(profitTotals(games, rates)).toMatchObject({ courts: 21300, shuttles: 0, profit: 5700 });
});

it('does not assume zero shuttle usage or invent court, duration or payment data', () => {
  const games = completedGames({
    a: game,
    b: { ...game, courts: '3 courts' },
    c: { ...game, duration: 'TBD' },
    d: { ...game, venue: 'Other' },
    'sheet-1': game,
    e: game,
  }, { ...ledger, payments: { ...ledger.payments, e: {
    [playerKey('Ada')]: { name: 'Ada', status: 'paid', method: 'sheet' },
  } } }, { b: 0, c: 0, d: 0, 'sheet-1': 0, e: 0 }, rates, now);
  const results = Object.fromEntries(profitGroups(games, 'session', rates).map(g => [g.key, g.totals]));
  expect(results.a).toMatchObject({ profit: null, shuttles: null, beforeShuttles: 6750 });
  for (const key of ['b', 'c', 'd']) expect(results[key]).toMatchObject({ profit: null, courts: null });
  expect(results.e).toMatchObject({ profit: null, unverified: 1 });
  expect(results['sheet-1']).toMatchObject({ profit: null, unverified: 3 });
});

it('groups by Stockholm start across Monday and month boundaries and rounds after summing', () => {
  const games = completedGames({
    a: { ...game, startsAt: '2030-03-31T23:30' },
    b: { ...game, startsAt: '2030-04-01T00:30' },
    c: { ...game, startsAt: '2030-04-01T00:30', venue: 'Sollentuna' },
    d: { ...game, startsAt: '2030-04-02T18:30' },
  }, ledger, { a: 1, b: 1, c: 1, d: 1 }, rates, now);
  expect(profitGroups(games, 'week', rates).map(g => g.key)).toEqual(['2030-04-01', '2030-03-25']);
  expect(profitGroups(games, 'month', rates).map(g => g.key)).toEqual(['2030-04', '2030-03']);
  expect(profitGroups(games, 'session', rates)).toHaveLength(4);
  const april = profitGroups(games, 'month', rates)[0];
  expect(april.totals.shuttles).toBe(1100);
  expect(april.totals.profit).toBeLessThan(0);
});

it('opens a period breakdown, changes grouping and filters by venue', () => {
  render(<ProfitReport sessions={{ a: game, b: { ...game, venue: 'Sollentuna' } }}
    usage={{ a: 2 }} now={now} ledger={ledger} rates={rates} />);
  expect(screen.getByRole('status').textContent).toContain('1 session needs a shuttle count');
  const weeks = screen.getByRole('list', { name: 'Profit by week' });
  expect(within(weeks).getAllByRole('listitem')).toHaveLength(1);
  fireEvent.click(within(weeks).getByText('2 sessions'));
  expect(within(weeks).getByText(/Add a count/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Session' }));
  const list = screen.getByRole('list', { name: 'Profit by session' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Frescati' }));
  expect(screen.queryByRole('status')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Month' }));
  const months = screen.getByRole('list', { name: 'Profit by month' });
  expect(within(months).getByText('February 2030')).toBeTruthy();
  expect(months.querySelector('summary')?.textContent).toContain('60,17');
});

it.each([
  ['2030-02-01T18:00', '2hrs', 4, 2],
  ['2030-02-01T16:00', '2hrs', 0, 6],
  ['2030-02-01T20:00', '2hrs', 0, 6],
  ['2030-02-01T17:30', '1hr', 1, 2],
  ['2030-02-01T19:30', '2hrs', 1, 5],
  ['2030-02-01T17:00', '4hrs', 4, 8],
  ['2030-02-03T18:00', '2hrs', 0, 6],
  ['2030-02-03T10:00', '2hrs', 0, 6],
  ['2030-07-05T18:30', '1hr', 2, 1],
] as const)('prices Stockholm court time at %s for %s', (startsAt, duration, contractHours, clipHours) => {
  const [result] = completedGames({ a: { ...game, startsAt, duration } }, ledger, {}, rates, now);
  expect(result.hall).toMatchObject({
    contractHours, clipHours, cost: 100 * (contractHours * 41 + clipHours * 53),
  });
});

it('uses clip cards for unnumbered off-contract bookings and rolls both prices into each period', () => {
  const games = completedGames({
    a: { ...game, duration: '2hrs', courts: '1' },
    b: { ...game, duration: '2hrs', courts: '2 courts', startsAt: '2030-02-03T10:00' },
  }, ledger, {}, rates, now);
  for (const period of ['week', 'month'] as const) {
    expect(profitGroups(games, period, rates)[0].totals.courts).toBe(29400);
  }
});

it('shows the two rates as separate court-hours for an overlapping booking', () => {
  render(<ProfitReport sessions={{ a: { ...game, startsAt: '2030-02-01T19:30', duration: '2hrs' } }}
    usage={{ a: 0 }} now={now} ledger={ledger} rates={rates} />);
  expect(screen.getByText(/Friday 18:00–20:00/)).toBeTruthy();
  expect(screen.getByText(/Contract · 1 court-hour × 41.*MATCHi clip card · 5 court-hours × 53/)).toBeTruthy();
});

it('reconciles 23 charges to 20 paid places for each reporting period without changing the ledger', () => {
  const players = Array.from({ length: 23 }, (_, i) => 'Player ' + i);
  const payments: NonNullable<Ledger['payments']> = { a: {} };
  players.forEach((name, i) => {
    payments.a[playerKey(name)] = { name, amount: 10000, status: 'paid',
      method: i === 20 ? 'sheet' : i === 21 ? 'prepaid' : 'external' };
  });
  const games = completedGames({ a: { ...game, players: players.slice(0, 20).join(', ') + ', PLAYER 0',
    waitlist: players[20] } }, { payments }, { a: 4 }, rates, now);
  expect(games[0]).toMatchObject({ paidCount: 20, prepaid: 0, excluded: players.slice(20) });
  for (const period of ['session', 'week', 'month'] as const) {
    expect(profitGroups(games, period, rates)[0].totals.paid).toBe(200000);
  }
  expect(Object.keys(payments.a)).toHaveLength(23);
});
