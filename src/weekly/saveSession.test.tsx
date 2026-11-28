import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { SessionEditor } from './SessionEditor';
import { saveWeeklySession } from './saveSession';

const url = new URL('https://example.test/weeklyClub/sessions/sun.json');
const session = {
  startsAt: '2026-11-29T10:00',
  duration: '2hrs',
  venue: 'Sollentuna',
  courts: '6,8',
  players: 'Ada, Bo',
  notes: '',
  cancelled: false,
  revision: 2,
};
const latest = () => Response.json(session, { headers: { ETag: 'current' } });
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('saves edited courts with the server version and preserves players', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(latest())
    .mockResolvedValueOnce(new Response());
  vi.stubGlobal('fetch', fetcher);
  const close = vi.fn();
  render(
    <SessionEditor
      initial={session}
      onClose={close}
      onSave={(value) =>
        saveWeeklySession(url, value, 2, async () => 'test-token')
      }
    />,
  );
  fireEvent.change(screen.getByLabelText('Court numbers'), {
    target: { value: '6,7' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));
  await act(async () => {});
  expect(close).toHaveBeenCalledOnce();
  const [target, options] = fetcher.mock.calls[1];
  expect(target.searchParams.get('auth')).toBe('test-token');
  expect(options.headers['if-match']).toBe('current');
  expect(JSON.parse(options.body)).toMatchObject({
    courts: '6,7',
    capacity: 10,
    players: 'Ada, Bo',
    revision: 3,
  });
});

it('unlocks the editor, preserves typed courts and aborts a stalled request', async () => {
  vi.useFakeTimers();
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(latest())
    .mockReturnValueOnce(new Promise(() => {}));
  vi.stubGlobal('fetch', fetcher);
  const close = vi.fn();
  render(
    <SessionEditor
      initial={session}
      onClose={close}
      onSave={(value) => saveWeeklySession(url, value, 2, async () => 'token')}
    />,
  );
  fireEvent.change(screen.getByLabelText('Court numbers'), {
    target: { value: '6,7' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save session' }));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(fetcher.mock.calls[1][1].signal.aborted).toBe(true);
  expect(screen.getByRole('alert').textContent).toMatch(/did not confirm/);
  expect(
    (screen.getByRole('button', { name: 'Save session' }) as HTMLButtonElement)
      .disabled,
  ).toBe(false);
  expect(
    (screen.getByLabelText('Court numbers') as HTMLInputElement).value,
  ).toBe('6,7');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(close).toHaveBeenCalledOnce();
});

it('reports a conflict if a newer revision arrives before or during the save', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(latest())
    .mockResolvedValueOnce(latest())
    .mockResolvedValueOnce(new Response(null, { status: 412 }));
  vi.stubGlobal('fetch', fetcher);
  await expect(
    saveWeeklySession(url, session, 1, async () => 'token'),
  ).rejects.toThrow(/Another organizer/);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await expect(
    saveWeeklySession(url, session, 2, async () => 'token'),
  ).rejects.toThrow(/Another organizer/);
  expect(fetcher).toHaveBeenCalledTimes(3);
});
