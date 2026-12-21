import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWakeLock } from './useWakeLock';

function Probe({ active }: { active: boolean }) {
  useWakeLock(active);
  return null;
}

function mockWakeLock() {
  const release = vi.fn(async () => undefined);
  const request = vi.fn(async () => ({
    release,
    addEventListener: vi.fn(),
  }));
  Object.defineProperty(navigator, 'wakeLock', {
    value: { request },
    configurable: true,
  });
  return { request, release };
}

afterEach(() => {
  // @ts-expect-error test cleanup
  delete navigator.wakeLock;
  vi.restoreAllMocks();
});

describe('useWakeLock', () => {
  it('requests a screen lock while active and releases on unmount', async () => {
    const { request, release } = mockWakeLock();
    const { unmount } = render(<Probe active />);
    await act(async () => undefined);
    expect(request).toHaveBeenCalledWith('screen');
    unmount();
    expect(release).toHaveBeenCalled();
  });

  it('does not request while inactive, requests when activated', async () => {
    const { request } = mockWakeLock();
    const { rerender } = render(<Probe active={false} />);
    await act(async () => undefined);
    expect(request).not.toHaveBeenCalled();
    rerender(<Probe active />);
    await act(async () => undefined);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('re-requests when the tab becomes visible again after the lock was dropped', async () => {
    const { request, release } = mockWakeLock();
    let onRelease: (() => void) | undefined;
    request.mockImplementation((async () => ({
      release,
      addEventListener: (_type: string, listener: () => void) => {
        onRelease = listener;
      },
    })) as typeof request);
    render(<Probe active />);
    await act(async () => undefined);
    expect(request).toHaveBeenCalledTimes(1);
    // Browser drops the lock when the tab hides.
    act(() => onRelease?.());
    act(() => document.dispatchEvent(new Event('visibilitychange')));
    await act(async () => undefined);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('is a no-op where the API is unsupported', async () => {
    const { unmount } = render(<Probe active />);
    await act(async () => undefined);
    expect(() => unmount()).not.toThrow();
  });

  it('swallows a refused request', async () => {
    const request = vi.fn(async () => {
      throw new Error('refused');
    });
    Object.defineProperty(navigator, 'wakeLock', {
      value: { request },
      configurable: true,
    });
    const { unmount } = render(<Probe active />);
    await act(async () => undefined);
    expect(request).toHaveBeenCalled();
    expect(() => unmount()).not.toThrow();
  });
});
