import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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

it('mobile: range toggle once, filter button does not repeat the period', () => {
  stubWidth(390);
  render(
    <ScheduleFilters range="upcoming" venue="" venues={['Frescati']} canViewArchive
      onRange={() => {}} onVenue={() => {}} />,
  );
  expect(screen.getAllByRole('button', { name: 'Upcoming' })).toHaveLength(1);
  expect(screen.getByRole('button', { name: 'Past' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Archived' })).toBeTruthy();
  const toggle = screen.getByRole('button', { name: /Schedule filters/ });
  expect(toggle.textContent).toContain('Filters');
  expect(toggle.textContent).not.toContain('Upcoming');
  fireEvent.click(toggle);
  expect(screen.getByLabelText('Filter by venue')).toBeTruthy();
});

it('mobile past mode: month filter inside panel, label shows chosen month', () => {
  stubWidth(360);
  render(
    <ScheduleFilters range="past" venue="Frescati" venues={['Frescati']} canViewArchive={false}
      month="2026-12" months={[{ value: '2026-12', label: 'Dec 2026', count: 3 }]}
      onRange={() => {}} onVenue={() => {}} onMonth={() => {}} />,
  );
  const toggle = screen.getByRole('button', { name: /Schedule filters/ });
  expect(toggle.textContent).toContain('Dec 2026');
  fireEvent.click(toggle);
  expect(screen.getByLabelText('Filter past sessions by month')).toBeTruthy();
});
