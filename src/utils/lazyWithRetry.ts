import { lazy } from 'react';

/**
 * Wraps `React.lazy` to recover from "Failed to fetch dynamically imported module"
 * errors that happen after a deploy. The user's old bundle references chunk hashes
 * that no longer exist on the server (Vite re-hashes assets on every build). When
 * we detect that, force a one-time hard reload to fetch fresh chunks.
 *
 * Guards against infinite reload loops via sessionStorage.
 */
const RELOAD_FLAG = 'chunk-reload-attempted';

function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const e = err as { name?: string; message?: string };
  if (e.name === 'ChunkLoadError') return true;
  const msg = e.message || '';
  return (
    msg.includes('Failed to fetch dynamically imported module') ||
    msg.includes('Importing a module script failed') ||
    msg.includes("error loading dynamically imported module") ||
    msg.includes('Loading chunk')
  );
}

type LazyComponent = Awaited<ReturnType<Parameters<typeof lazy>[0]>>['default'];

export function lazyWithRetry<T extends LazyComponent>(
  factory: () => Promise<{ default: T }>,
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      if (isChunkLoadError(err)) {
        const alreadyTried = sessionStorage.getItem(RELOAD_FLAG);
        if (!alreadyTried) {
          sessionStorage.setItem(RELOAD_FLAG, '1');
          // Hard reload bypasses cached HTML and pulls in the new bundle map.
          window.location.reload();
          // Return a never-resolving promise so React's Suspense waits while
          // the page tears down. Anything we return synchronously would
          // briefly render before the reload kicks in.
          return new Promise<{ default: T }>(() => {});
        }
      }
      throw err;
    }
  });
}

/**
 * Clears the reload flag once the app has rendered successfully.
 * Call this after the first successful navigation/render so a future
 * deploy in the same session can recover again.
 */
export function clearChunkReloadFlag() {
  try { sessionStorage.removeItem(RELOAD_FLAG); } catch { /* ignore */ }
}
