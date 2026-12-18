import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, renderHook } from '@testing-library/react';
import { BP, useIsAtLeast, useScreenClass } from '../breakpoints';
import { mockViewportWidth } from '../../../test/matchMedia';

let restore: (() => void) | undefined;
afterEach(() => { cleanup(); restore?.(); restore = undefined; });

describe('breakpoints', () => {
  it('exposes the Tailwind breakpoints', () => {
    expect(BP).toEqual({ sm: 640, md: 768, lg: 1024 });
  });

  it.each([
    [320, 'phone'],
    [639, 'phone'],
    [640, 'tablet'],
    [768, 'tablet'],
    [1023, 'tablet'],
    [1024, 'desktop'],
    [1440, 'desktop'],
  ] as const)('useScreenClass at %ipx is %s', (width, expected) => {
    restore = mockViewportWidth(width);
    expect(renderHook(() => useScreenClass()).result.current).toBe(expected);
  });

  it('useIsAtLeast follows the viewport', () => {
    restore = mockViewportWidth(700);
    expect(renderHook(() => useIsAtLeast(BP.md)).result.current).toBe(false);
    expect(renderHook(() => useIsAtLeast(BP.sm)).result.current).toBe(true);
  });

  it('useIsAtLeast does not throw without matchMedia and reports the fallback', () => {
    // jsdom >= 31 implements matchMedia; remove it to exercise the fallback.
    const original = window.matchMedia;
    // @ts-expect-error simulating an environment without matchMedia
    delete window.matchMedia;
    try {
      expect(typeof window.matchMedia).not.toBe('function');
      expect(renderHook(() => useIsAtLeast(BP.md)).result.current).toBe(true);
      expect(renderHook(() => useIsAtLeast(BP.md, false)).result.current).toBe(false);
    } finally {
      window.matchMedia = original;
    }
  });
});
