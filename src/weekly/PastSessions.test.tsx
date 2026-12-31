import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PastSessions } from './PastSessions';
import type { Session } from './schedule';

const session = (patch: Partial<Session>): Session => ({
  venue: 'Frescati',
  startsAt: '2026-12-27T10:00',
  duration: '2hrs',
  courts: '6,7,8',
  notes: '',
  cancelled: false,
  revision: 1,
  players: 'Ada, Bo',
  ...patch,
});

const items: [string, Session][] = [
  ['dec', session({})],
  ['pink', session({ venue: 'Sundbyberg', startsAt: '2026-12-20T10:00', players: 'Cal' })],
  ['nov', session({ venue: 'Sollentuna', startsAt: '2026-11-29T10:00', players: 'Dee' })],
];

it('shows past sessions grouped by month with month, venue and search filters', () => {
  render(<PastSessions items={items} />);
  expect(screen.getByRole('heading', { name: /Past sessions/ })).toBeTruthy();
  expect(screen.getByText('3 sessions')).toBeTruthy();
  expect(screen.getByText('December 2026')).toBeTruthy();
  expect(screen.getByText('November 2026')).toBeTruthy();
  // Sundbyberg keeps its pink venue key.
  expect(
    screen.getByRole('button', { name: /Sundbyberg/ }).getAttribute('data-venue'),
  ).toBe('sundbyberg');

  fireEvent.change(screen.getByLabelText('Filter past sessions by month'), {
    target: { value: '2026-11' },
  });
  expect(screen.getByText('1 of 3 sessions')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Sundbyberg/ })).toBeNull();
  expect(screen.getByRole('button', { name: /Sollentuna/ })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: /Clear filters/ }));
  expect(screen.getByText('3 sessions')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Filter past sessions by venue'), {
    target: { value: 'Sundbyberg' },
  });
  expect(screen.getByText('1 of 3 sessions')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Search past sessions'), {
    target: { value: 'nobody' },
  });
  expect(screen.getByText('No past sessions match these filters.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByText('3 sessions')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Search past sessions'), {
    target: { value: 'dee' },
  });
  expect(screen.getByRole('button', { name: /Sollentuna/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Frescati/ })).toBeNull();
});

it('opens the roster detail inline and pages long histories with show more', () => {
  const many: [string, Session][] = Array.from({ length: 15 }, (_, index) => [
    's' + index,
    session({ startsAt: '2026-12-' + String(28 - index).padStart(2, '0') + 'T10:00' }),
  ]);
  const renderDetail = vi.fn((id: string) => <p>Roster for {id}</p>);
  render(<PastSessions items={many} renderDetail={renderDetail} />);
  expect(screen.getAllByRole('button', { name: /Frescati/ })).toHaveLength(12);
  fireEvent.click(screen.getByRole('button', { name: /Show more past sessions \(3 more\)/ }));
  expect(screen.getAllByRole('button', { name: /Frescati/ })).toHaveLength(15);

  const first = screen.getAllByRole('button', { name: /Frescati/ })[0];
  fireEvent.click(first);
  expect(first.getAttribute('aria-expanded')).toBe('true');
  expect(screen.getByText('Roster for s0')).toBeTruthy();
  fireEvent.click(first);
  expect(screen.queryByText('Roster for s0')).toBeNull();
});

it('shows an empty state when there is no history yet', () => {
  render(<PastSessions items={[]} />);
  expect(screen.getByText('No past sessions yet.')).toBeTruthy();
  expect(screen.queryByLabelText('Filter past sessions by month')).toBeNull();
});
