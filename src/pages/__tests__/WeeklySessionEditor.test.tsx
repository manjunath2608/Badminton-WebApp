import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { WeeklyPage } from '../WeeklyPage';

const save = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../components/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'owner' },
    appUser: { uid: 'owner', role: 'owner' },
  }),
}));
vi.mock('../../weekly/useWeeklySchedule', () => ({
  useWeeklySchedule: () => ({
    source: 'app',
    members: {},
    saveSession: save,
    records: {
      sunday: {
        startsAt: '2099-11-29T10:00',
        venue: 'Sollentuna',
        duration: '2hrs',
        courts: '3,4',
        players: 'Ada, Bo',
        notes: '',
        cancelled: false,
        revision: 2,
      },
    },
  }),
}));
afterEach(cleanup);

it('removes the selected session’s editor after saving and after closing it again', async () => {
  render(
    <MemoryRouter>
      <WeeklyPage workspace />
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Edit session' }));
  fireEvent.change(screen.getByLabelText('Court numbers'), {
    target: { value: '6,7' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(save).toHaveBeenCalledWith(
    'sunday',
    expect.objectContaining({ courts: '6,7', capacity: 10, revision: 3 }),
    2,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Edit session' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
