import { afterEach, expect, it, vi } from 'vitest';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { SessionEditor } from './SessionEditor';
import {
  dateForWeekday,
  regularSlots,
  validateSessionStart,
  weekdayOf,
} from './sessionSlots';

const session = {
  venue: 'Frescati',
  startsAt: '2026-12-04T18:00',
  duration: '2hrs',
  courts: '6,7,8',
  players: 'Ada',
  notes: '',
  revision: 1,
  cancelled: false,
};
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('skips started times and existing bookings at the selected venue in Stockholm', () => {
  const before = new Date('2026-12-04T16:59Z');
  expect(regularSlots('Sollentuna', { f: session }, before)[0].start).toBe(
    '2026-12-04T18:00',
  );
  expect(regularSlots('Frescati', { f: session }, before)[0].start).toBe(
    '2026-12-11T18:00',
  );
  expect(
    regularSlots('Frescati', {}, new Date('2026-12-04T17:00Z'))[0].start,
  ).toBe('2026-12-11T18:00');
  expect(
    regularSlots('Frescati', {}, new Date('2027-03-28T07:59Z'))[1].start,
  ).toBe('2027-03-28T10:00');
  expect(() => validateSessionStart('2027-03-28T02:30')).toThrow();
  expect(() => validateSessionStart('2026-12-04T18:01')).toThrow();
});
it('creates a custom half-hour booking from a preset and reuses courts without copying players', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  render(
    <SessionEditor
      sessions={{ past: { ...session, startsAt: '2020-12-04T18:00' } }}
      onSave={save}
      onClose={vi.fn()}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Sunday.*10:00/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Custom date and time' }));
  expect(
    (screen.getByLabelText('Start time (Stockholm)') as HTMLSelectElement)
      .options,
  ).toHaveLength(48);
  fireEvent.change(screen.getByLabelText('Session date'), {
    target: { value: '2027-12-04' },
  });
  fireEvent.change(screen.getByLabelText('Start time (Stockholm)'), {
    target: { value: '16:30' },
  });
  fireEvent.click(screen.getByRole('button', { name: /Use previous courts/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Create session' }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        startsAt: '2027-12-04T16:30',
        venue: 'Frescati',
        courts: '6,7,8',
        capacity: 15,
        players: '',
        duration: '2hrs',
      }),
    ),
  );
});

it('saves the next Friday at the filtered venue and preserves an old off-grid time on a courts-only edit', async () => {
  vi.setSystemTime(new Date('2026-11-29T07:00Z'));
  const save = vi.fn().mockResolvedValue(undefined);
  const editor = render(
    <SessionEditor defaultVenue="Sollentuna" onSave={save} onClose={vi.fn()} />,
  );
  fireEvent.click(
    screen.getByRole('button', { name: /Friday.*18:00.*4 Dec 2026/ }),
  );
  fireEvent.change(screen.getByLabelText('Court numbers'), {
    target: { value: '6-7' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create session' }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        startsAt: '2026-12-04T18:00',
        venue: 'Sollentuna',
        capacity: 10,
      }),
    ),
  );
  editor.unmount();
  render(
    <SessionEditor
      initial={{ ...session, startsAt: '2026-11-20T18:15' }}
      onSave={save}
      onClose={vi.fn()}
    />,
  );
  fireEvent.change(screen.getByLabelText('Court numbers'), {
    target: { value: '1,2' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        startsAt: '2026-11-20T18:15',
        players: 'Ada',
        revision: 2,
      }),
    ),
  );
});

it('moves a custom start to the chosen weekday', () => {
  // 2026-12-04 is a Friday.
  expect(weekdayOf('2026-12-04')).toBe(5);
  expect(dateForWeekday('2026-12-04', 5)).toBe('2026-12-04');
  expect(dateForWeekday('2026-12-04', 3)).toBe('2026-12-09');
  expect(dateForWeekday('2026-12-04', 0)).toBe('2026-12-06');
});

it('creates a Sundbyberg session on a custom day and time', async () => {
  vi.setSystemTime(new Date('2026-11-29T07:00Z'));
  const save = vi.fn().mockResolvedValue(undefined);
  render(<SessionEditor onSave={save} onClose={vi.fn()} />);
  const sundbyberg = screen.getByRole('radio', { name: 'Sundbyberg' });
  expect(sundbyberg.closest('label')?.getAttribute('data-venue')).toBe(
    'sundbyberg',
  );
  fireEvent.click(sundbyberg);
  fireEvent.click(screen.getByRole('button', { name: 'Custom date and time' }));
  fireEvent.change(screen.getByLabelText('Session date'), {
    target: { value: '2026-12-04' },
  });
  fireEvent.change(screen.getByLabelText('Start day'), {
    target: { value: '3' },
  });
  fireEvent.change(screen.getByLabelText('Start time (Stockholm)'), {
    target: { value: '19:30' },
  });
  fireEvent.change(screen.getByLabelText('Court numbers'), {
    target: { value: '1,2,3' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create session' }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({
        venue: 'Sundbyberg',
        // Wednesday after the Friday 4 Dec 2026 preset the custom form opened on.
        startsAt: '2026-12-09T19:30',
        courts: '1,2,3',
      }),
    ),
  );
});
