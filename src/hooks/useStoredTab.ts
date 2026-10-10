import { useCallback, useState } from 'react';

function readStored(storageKey: string): string | null {
  try {
    return window.sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function writeStored(storageKey: string, value: string) {
  try {
    window.sessionStorage.setItem(storageKey, value);
  } catch {
    /* private mode / blocked storage: the tab simply is not remembered */
  }
}

/** Raw remembered selection (sessionStorage, failure-safe). Call before any early return. */
export function useStoredTab(storageKey: string) {
  const [stored, setStored] = useState<string | null>(() => readStored(storageKey));
  const select = useCallback((key: string) => {
    setStored(key);
    writeStored(storageKey, key);
  }, [storageKey]);
  return [stored, select] as const;
}

/**
 * Selected tab that survives reloads within the browser session. A remembered tab that is no
 * longer available (its section lost its content) falls back to `fallback`.
 */
export function useRememberedTab(storageKey: string, availableKeys: string[], fallback: string) {
  const [stored, select] = useStoredTab(storageKey);
  const active = stored && availableKeys.includes(stored) ? stored : fallback;
  return [active, select] as const;
}
