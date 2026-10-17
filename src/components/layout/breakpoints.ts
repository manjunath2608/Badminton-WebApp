import { useCallback, useSyncExternalStore } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery';

/** Tailwind breakpoints in px. Layout classes only ever switch at `sm`, `md` and `lg`. */
export const BP = { sm: 640, md: 768, lg: 1024 } as const;

export type ScreenClass = 'phone' | 'tablet' | 'desktop';

/**
 * phone < 640, tablet 640-1023, desktop >= 1024 (the nav switches to the sidebar at `lg`).
 * Built on `hooks/useMediaQuery`, so it needs `window.matchMedia` (stub it in jsdom tests with
 * `src/test/matchMedia.ts`). Prefer CSS breakpoint classes; use this only when the DOM itself must differ.
 */
export function useScreenClass(): ScreenClass {
  const isTablet = useMediaQuery(`(min-width: ${BP.sm}px)`);
  const isDesktop = useMediaQuery(`(min-width: ${BP.lg}px)`);
  if (isDesktop) return 'desktop';
  if (isTablet) return 'tablet';
  return 'phone';
}

/**
 * `true` once the viewport is at least `px` wide. Unlike `useMediaQuery` it never throws when
 * `matchMedia` is missing (jsdom): it then reports `fallback` (desktop by default).
 */
export function useIsAtLeast(px: number, fallback = true): boolean {
  const query = `(min-width: ${px}px)`;
  const supported = typeof window !== 'undefined' && typeof window.matchMedia === 'function';
  const subscribe = useCallback((onChange: () => void) => {
    if (!supported) return () => {};
    const mq = window.matchMedia(query);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [query, supported]);
  const getSnapshot = useCallback(() => (supported ? window.matchMedia(query).matches : fallback), [query, supported, fallback]);
  return useSyncExternalStore(subscribe, getSnapshot, () => fallback);
}
