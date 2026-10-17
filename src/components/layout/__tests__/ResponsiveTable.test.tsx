import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { ResponsiveTable, type ResponsiveColumn } from '../ResponsiveTable';
import { mockViewportWidth } from '../../../test/matchMedia';

interface Row { id: string; team: string; played: number; points: number }
const rows: Row[] = [{ id: 'a', team: 'Alpha', played: 3, points: 9 }, { id: 'b', team: 'Bravo', played: 2, points: 4 }];
const columns: ResponsiveColumn<Row>[] = [
  { key: 'team', header: 'Team', cell: (r) => r.team },
  { key: 'played', header: 'Played', cell: (r) => r.played, className: 'text-right' },
  { key: 'points', header: 'Points', cell: (r) => r.points, hideOnPhone: true },
];
const renderTable = (extra: Partial<Parameters<typeof ResponsiveTable<Row>>[0]> = {}) => render(
  <ResponsiveTable rows={rows} columns={columns} rowKey={(r) => r.id} renderCard={(r) => <div data-testid="card">{r.team} card</div>} caption="All teams" {...extra} />,
);

let restore: (() => void) | undefined;
// ScrollableTable (common) observes its size; jsdom has no ResizeObserver.
beforeEach(() => {
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
});
afterEach(() => { cleanup(); restore?.(); restore = undefined; });

describe('ResponsiveTable', () => {
  it('< md: a stack of cards from renderCard, no table', () => {
    restore = mockViewportWidth(390);
    renderTable();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByTestId('card')).toHaveLength(2);
    expect(screen.getByText('Alpha card')).toBeTruthy();
    expect(screen.getByRole('list', { name: 'All teams' })).toBeTruthy();
  });

  it('>= md: a real table with captioned, scoped headers inside ScrollableTable and no cards', () => {
    restore = mockViewportWidth(768);
    renderTable();
    expect(screen.queryAllByTestId('card')).toHaveLength(0);
    const table = screen.getByRole('table', { name: 'All teams' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Team', 'Played', 'Points']);
    expect(within(table).getAllByRole('columnheader')[0].getAttribute('scope')).toBe('col');
    expect(within(table).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByRole('row', { name: /Alpha 3 9/ })).toBeTruthy();
    expect(table.parentElement?.className).toContain('overflow-x-auto');
  });

  it('applies column classes and hideOnPhone', () => {
    restore = mockViewportWidth(1024);
    renderTable();
    const headers = screen.getAllByRole('columnheader');
    expect(headers[1].className).toContain('text-right');
    expect(headers[2].className).toContain('hidden sm:table-cell');
  });

  it('falls back to the table when matchMedia is unavailable (jsdom)', () => {
    renderTable();
    expect(screen.getByRole('table')).toBeTruthy();
  });

  it('shows the empty node instead of an empty table / list', () => {
    renderTable({ rows: [], empty: <p>No teams yet</p> });
    expect(screen.getByText('No teams yet')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
