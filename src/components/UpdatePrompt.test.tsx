import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UpdatePrompt, type UpdatePromptDeps } from './UpdatePrompt';
import { fetchNewerVersion, isNewerVersion } from '../utils/appUpdate';

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function makeDeps(overrides: Partial<UpdatePromptDeps> = {}) {
  const updateSW = vi.fn(async () => undefined);
  let needRefresh: (() => void) | undefined;
  const registration = { update: vi.fn(async () => undefined), waiting: null };
  const deps: UpdatePromptDeps = {
    register: vi.fn(async (callbacks) => {
      needRefresh = callbacks.onNeedRefresh;
      callbacks.onRegistered(registration as never);
      return updateSW;
    }),
    checkVersion: vi.fn(async () => null),
    reload: vi.fn(),
    ...overrides,
  };
  return { deps, updateSW, registration, fireNeedRefresh: () => act(() => needRefresh?.()) };
}

describe('UpdatePrompt', () => {
  it('stays hidden when no update is waiting', async () => {
    const { deps } = makeDeps();
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
  });

  it('shows on needRefresh and Refresh activates the waiting worker', async () => {
    const { deps, updateSW, fireNeedRefresh } = makeDeps();
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    fireNeedRefresh();
    fireEvent.click(await screen.findByRole('button', { name: 'Refresh' }));
    expect(updateSW).toHaveBeenCalledWith(true);
  });

  it('shows the newer version from the version check', async () => {
    const { deps } = makeDeps({ checkVersion: vi.fn(async () => '9.9.9') });
    render(<UpdatePrompt deps={deps} />);
    expect(await screen.findByText(/New version available \(v9\.9\.9\)/)).toBeTruthy();
  });

  it('dismiss hides it for the session', async () => {
    const { deps, fireNeedRefresh } = makeDeps();
    const { unmount } = render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    fireNeedRefresh();
    fireEvent.click(await screen.findByRole('button', { name: 'Dismiss update prompt' }));
    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
    unmount();
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    fireNeedRefresh();
    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
  });

  it('checks periodically and on visibility return', async () => {
    vi.useFakeTimers();
    const checkVersion = vi.fn(async () => null);
    const { deps, registration } = makeDeps({ checkVersion, checkIntervalMs: 30 * 60 * 1000 });
    render(<UpdatePrompt deps={deps} />);
    await act(async () => {
      vi.advanceTimersByTime(0);
    });
    expect(checkVersion).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(30 * 60 * 1000);
    });
    expect(checkVersion).toHaveBeenCalledTimes(2);
    expect(registration.update).toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(61_000);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(checkVersion).toHaveBeenCalledTimes(3);
  });
});

describe('appUpdate helpers', () => {
  it('compares versions numerically', () => {
    expect(isNewerVersion('2.12.0', '2.11.2')).toBe(true);
    expect(isNewerVersion('2.11.2', '2.11.2')).toBe(false);
    expect(isNewerVersion('2.9.0', '2.11.0')).toBe(false);
    expect(isNewerVersion('v3.0.0', '2.99.9')).toBe(true);
  });

  it('fetchNewerVersion returns only newer deployed versions', async () => {
    const fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ version: '2.12.0' }), { status: 200 }),
    ) as never;
    await expect(fetchNewerVersion('2.11.2', fetchFn, '/')).resolves.toBe('2.12.0');
    await expect(fetchNewerVersion('2.12.0', fetchFn, '/')).resolves.toBeNull();
    const failing = vi.fn(async () => {
      throw new Error('offline');
    }) as never;
    await expect(fetchNewerVersion('2.11.2', failing, '/')).resolves.toBeNull();
  });
});
