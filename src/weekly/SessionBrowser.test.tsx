import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SessionBrowser } from './SessionBrowser';
import { playerKey } from './club';
import type { StatusMap } from './finance';

it('badges only known unpaid roster places in past sessions and updates when paid', () => {
  const session = {
    venue: 'Frescati',
    startsAt: '2026-11-29T10:00',
    duration: '2hrs',
    courts: '6',
    notes: '',
    cancelled: false,
    revision: 1,
    players: 'Ada, Bo, BO, Cal',
    waitlist: 'Dee',
    signups: { bo: { name: 'Bo', at: 10 } },
  };
  const id = 'sheet-1';
  const statuses: StatusMap = {
    [id]: { [playerKey('Ada')]: 'paid', [playerKey('Dee')]: 'unpaid' },
  };
  const props = {
    onSelect: vi.fn(),
    query: '',
    onQuery: vi.fn(),
    loaded: true,
    items: [[id, session] as [string, typeof session]],
  };
  const { rerender } = render(<SessionBrowser {...props} />);
  const button = () => screen.getByRole('button', { name: /Frescati/ });
  expect(button().getAttribute('aria-label')).not.toContain('unpaid');
  rerender(<SessionBrowser {...props} pastPayments={{ statuses: null }} />);
  expect(button().getAttribute('aria-label')).not.toContain('unpaid');
  rerender(<SessionBrowser {...props} pastPayments={{ statuses }} />);
  expect(button().getAttribute('aria-label')).toContain('1 unpaid');
  rerender(
    <SessionBrowser
      {...props}
      pastPayments={{
        statuses,
        payments: {
          [id]: {
            [playerKey('Bo')]: {
              name: 'Bo',
              status: 'paid',
              method: 'external',
            },
          },
        },
      }}
    />,
  );
  expect(button().getAttribute('aria-label')).not.toContain('unpaid');
  rerender(
    <SessionBrowser
      {...props}
      items={[[id, { ...session, cancelled: true }]]}
      pastPayments={{ statuses }}
    />,
  );
  expect(button().getAttribute('aria-label')).not.toContain('unpaid');
});

it('labels Sundbyberg sessions with the pink venue key and Su badge', () => {
  const session = {
    venue: 'Sundbyberg',
    startsAt: '2026-12-09T19:30',
    duration: '2hrs',
    courts: '1,2,3',
    notes: '',
    cancelled: false,
    revision: 1,
    players: 'Ada',
  };
  render(
    <SessionBrowser
      onSelect={vi.fn()}
      query=""
      onQuery={vi.fn()}
      loaded
      items={[['sundbyberg-1', session]]}
    />,
  );
  const button = screen.getByRole('button', { name: /Sundbyberg/ });
  expect(button.getAttribute('data-venue')).toBe('sundbyberg');
  expect(button.textContent).toContain('Su');
});
