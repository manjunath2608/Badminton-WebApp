import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ScheduleFilters } from './ScheduleFilters';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function stubWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width: (\d+)px/.exec(query);
    return {
      matches: min ? width >= Number(min[1]) : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
}

it('mobile: venue dropdown inline, no redundant Filters expand button', () => {
  stubWidth(390);
  render(
    <ScheduleFilters range="upcoming" venue="" venues={['Frescati']} canViewArchive
      onRange={() => {}} onVenue={() => {}} />,
  );
  expect(screen.getAllByRole('button', { name: 'Upcoming' })).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Past' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Unfinished' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Archived' })).toBeNull();
  // Single venue control, visible immediately — no two-step expand.
  expect(screen.getAllByLabelText('Filter by venue')).toHaveLength(1);
  expect(screen.queryByRole('button', { name: /Filters/ })).toBeNull();
});

it('mobile past mode: venue and month dropdowns both inline', () => {
  stubWidth(360);
  render(
    <ScheduleFilters range="past" venue="Frescati" venues={['Frescati']} canViewArchive={false}
      month="2026-12" months={[{ value: '2026-12', label: 'Dec 2026', count: 3 }]}
      onRange={() => {}} onVenue={() => {}} onMonth={() => {}} />,
  );
  expect(screen.getAllByLabelText('Filter by venue')).toHaveLength(1);
  const month = screen.getByLabelText('Filter past sessions by month') as HTMLSelectElement;
  expect(month.value).toBe('2026-12');
  expect(screen.queryByRole('button', { name: /Filters/ })).toBeNull();
});
