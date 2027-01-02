import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UpdatePrompt, type UpdatePromptDeps } from './UpdatePrompt';
import {
  clearServiceWorkerAndCaches,
  fetchNewerVersion,
  isNewerVersion,
  pendingUpdateTarget,
  recordUpdateAttempt,
} from '../utils/appUpdate';
import { APP_VERSION } from '../version';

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
    hardReload: vi.fn(),
    clearServiceWorker: vi.fn(async () => undefined),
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
    const waitingWorker = { postMessage: vi.fn() };
    const { deps, fireNeedRefresh } = makeDeps({
      register: vi.fn(async (callbacks) => {
        (globalThis as never as { __nr?: () => void }).__nr = callbacks.onNeedRefresh;
        callbacks.onRegistered({ update: vi.fn(async () => undefined), waiting: waitingWorker } as never);
        return vi.fn(async () => undefined);
      }),
      serviceWorker: { addEventListener: vi.fn() } as never,
    });
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    act(() => (globalThis as never as { __nr?: () => void }).__nr?.());
    fireEvent.click(await screen.findByRole('button', { name: 'Refresh' }));
    await act(async () => undefined);
    expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    void fireNeedRefresh;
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


  it('escalates to clearing worker/caches when controllerchange never fires (iOS)', async () => {
    vi.useFakeTimers();
    const hanging = vi.fn(() => new Promise<void>(() => undefined));
    const hardReload = vi.fn();
    const reload = vi.fn();
    const waitingWorker = { postMessage: vi.fn() };
    const clearServiceWorker = vi.fn(async () => undefined);
    const { deps, fireNeedRefresh } = makeDeps({
      register: vi.fn(async (callbacks) => {
        callbacks.onRegistered({ update: vi.fn(async () => undefined), waiting: waitingWorker } as never);
        (globalThis as never as { __nr?: () => void }).__nr = callbacks.onNeedRefresh;
        return hanging;
      }),
      reload,
      hardReload,
      clearServiceWorker,
      serviceWorker: { addEventListener: vi.fn() } as never,
      refreshTimeoutMs: 4000,
    });
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    act(() => (globalThis as never as { __nr?: () => void }).__nr?.());
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => undefined);
    expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(hardReload).not.toHaveBeenCalled();
    await act(async () => { vi.advanceTimersByTime(4000); });
    expect(clearServiceWorker).toHaveBeenCalledTimes(1);
    expect(hardReload).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(60_000); });
    expect(hardReload).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    void fireNeedRefresh;
  });

  it('reloads once on controllerchange and the timeout does not double-reload', async () => {
    vi.useFakeTimers();
    const reload = vi.fn();
    const hardReload = vi.fn();
    let onControllerChange: (() => void) | undefined;
    const waitingWorker = { postMessage: vi.fn() };
    const { deps } = makeDeps({
      register: vi.fn(async (callbacks) => {
        callbacks.onRegistered({ update: vi.fn(async () => undefined), waiting: waitingWorker } as never);
        (globalThis as never as { __nr?: () => void }).__nr = callbacks.onNeedRefresh;
        return vi.fn(() => new Promise<void>(() => undefined));
      }),
      reload,
      hardReload,
      serviceWorker: {
        addEventListener: vi.fn((_type: string, cb: () => void) => { onControllerChange = cb; }),
      } as never,
      refreshTimeoutMs: 4000,
    });
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    act(() => (globalThis as never as { __nr?: () => void }).__nr?.());
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => undefined);
    act(() => onControllerChange?.());
    await act(async () => undefined);
    expect(reload).toHaveBeenCalledTimes(1);
    await act(async () => { vi.advanceTimersByTime(60_000); });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(hardReload).not.toHaveBeenCalled();
    expect(deps.clearServiceWorker).not.toHaveBeenCalled();
  });

  it('version.json-only detection (no waiting worker) clears worker/caches instead of plain-reloading the old shell', async () => {
    vi.useFakeTimers();
    const reload = vi.fn();
    const hardReload = vi.fn();
    const clearServiceWorker = vi.fn(async () => undefined);
    const { deps, updateSW, registration } = makeDeps({
      checkVersion: vi.fn(async () => '9.9.9'),
      reload,
      hardReload,
      clearServiceWorker,
    });
    render(<UpdatePrompt deps={deps} />);
    await act(async () => { vi.advanceTimersByTime(0); });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(registration.update).toHaveBeenCalled();
    expect(clearServiceWorker).toHaveBeenCalledTimes(1);
    expect(hardReload).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    expect(updateSW).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('badminton-update-reloaded')).toMatch(/^9\.9\.9@\d+$/);
  });

  it('auto-escalates once on load when a Refresh reload landed on the old version', async () => {
    sessionStorage.setItem('badminton-update-reloaded', `9.9.9@${Date.now()}`);
    const hardReload = vi.fn();
    const clearServiceWorker = vi.fn(async () => undefined);
    const { deps } = makeDeps({ hardReload, clearServiceWorker });
    const { unmount } = render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    expect(clearServiceWorker).toHaveBeenCalledTimes(1);
    expect(hardReload).toHaveBeenCalledTimes(1);
    unmount();
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    // Once per session: no reload loop if even the nuclear path lands old.
    expect(clearServiceWorker).toHaveBeenCalledTimes(1);
    expect(hardReload).toHaveBeenCalledTimes(1);
  });

  it('clears the attempt flag and does not escalate after a successful update', async () => {
    sessionStorage.setItem('badminton-update-reloaded', `${APP_VERSION}@${Date.now()}`);
    const hardReload = vi.fn();
    const clearServiceWorker = vi.fn(async () => undefined);
    const { deps } = makeDeps({ hardReload, clearServiceWorker });
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    expect(clearServiceWorker).not.toHaveBeenCalled();
    expect(hardReload).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('badminton-update-reloaded')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Refresh' })).toBeNull();
  });

  it('says Downloading until a waiting worker exists', async () => {
    const { deps } = makeDeps({ checkVersion: vi.fn(async () => '9.9.9') });
    render(<UpdatePrompt deps={deps} />);
    expect(await screen.findByText(/Downloading update/)).toBeTruthy();
  });

  it('Refresh waits for an installing worker instead of escalating after a few seconds', async () => {
    vi.useFakeTimers();
    const waitingWorker = { postMessage: vi.fn() };
    const registration: { update: ReturnType<typeof vi.fn>; waiting: unknown; installing: unknown } = {
      update: vi.fn(async () => undefined),
      waiting: null,
      installing: { state: 'installing' },
    };
    let onControllerChange: (() => void) | undefined;
    const reload = vi.fn();
    const clearServiceWorker = vi.fn(async () => undefined);
    const { deps } = makeDeps({
      register: vi.fn(async (callbacks) => {
        callbacks.onRegistered(registration as never);
        return vi.fn(async () => undefined);
      }),
      checkVersion: vi.fn(async () => '9.9.9'),
      reload,
      clearServiceWorker,
      serviceWorker: {
        addEventListener: vi.fn((_type: string, cb: () => void) => { onControllerChange = cb; }),
      } as never,
      refreshTimeoutMs: 4000,
      installTimeoutMs: 60_000,
    });
    render(<UpdatePrompt deps={deps} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    // Well past the old ~8s give-up point: still installing, no escalation.
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(clearServiceWorker).not.toHaveBeenCalled();
    expect(waitingWorker.postMessage).not.toHaveBeenCalled();
    // Install finishes: Refresh activates it and reloads on control change.
    registration.installing = null;
    registration.waiting = waitingWorker;
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(waitingWorker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    await act(async () => { onControllerChange?.(); });
    expect(reload).toHaveBeenCalledTimes(1);
    expect(clearServiceWorker).not.toHaveBeenCalled();
  });

  it('a stale pending attempt never auto-escalates on a later deploy', async () => {
    // Legacy untimestamped value (pre-2.12.6) and an expired timestamped one.
    sessionStorage.setItem('badminton-update-reloaded', 'pending');
    const hardReload = vi.fn();
    const clearServiceWorker = vi.fn(async () => undefined);
    const { deps } = makeDeps({
      checkVersion: vi.fn(async () => '9.9.9'),
      hardReload,
      clearServiceWorker,
    });
    render(<UpdatePrompt deps={deps} />);
    await act(async () => undefined);
    expect(await screen.findByText(/New version available/)).toBeTruthy();
    expect(clearServiceWorker).not.toHaveBeenCalled();
    expect(hardReload).not.toHaveBeenCalled();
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

  it('clearServiceWorkerAndCaches unregisters workers and deletes caches', async () => {
    const unregister = vi.fn(async () => true);
    const serviceWorker = {
      getRegistrations: vi.fn(async () => [{ unregister }, { unregister }]),
    } as never;
    const deleteCache = vi.fn(async () => true);
    const cacheStorage = {
      keys: vi.fn(async () => ['workbox-precache', 'firebase-cache']),
      delete: deleteCache,
    } as never;
    await clearServiceWorkerAndCaches(serviceWorker, cacheStorage);
    expect(unregister).toHaveBeenCalledTimes(2);
    expect(deleteCache).toHaveBeenCalledWith('workbox-precache');
    expect(deleteCache).toHaveBeenCalledWith('firebase-cache');
  });

  it('update attempts expire and legacy pending attempts are ignored', () => {
    const now = 1_000_000_000_000;
    recordUpdateAttempt('9.9.9', now);
    expect(pendingUpdateTarget('2.12.6', now + 60_000)).toBe('9.9.9');
    expect(pendingUpdateTarget('9.9.9', now + 60_000)).toBeNull();
    expect(pendingUpdateTarget('2.12.6', now + 11 * 60_000)).toBeNull();
    recordUpdateAttempt(null, now);
    expect(pendingUpdateTarget('2.12.6', now + 60_000)).toBe('pending');
    expect(pendingUpdateTarget('2.12.6', now + 11 * 60_000)).toBeNull();
    sessionStorage.setItem('badminton-update-reloaded', 'pending');
    expect(pendingUpdateTarget('2.12.6', now)).toBeNull();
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
