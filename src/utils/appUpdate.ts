/**
 * New-version detection for the PWA.
 *
 * Two signals, either one shows the update prompt:
 * 1. The service worker reports a waiting worker (onNeedRefresh) — the
 *    normal path once a deploy is installed in the background.
 * 2. A version.json check finds a newer release than the running bundle —
 *    covers tabs where no service worker controls the page yet (first
 *    visit, SW cleared, some in-app browsers).
 *
 * Nothing ever reloads on its own: the prompt is dismissible and the
 * user taps Refresh when it suits them (never mid-score).
 */
export const UPDATE_CHECK_INTERVAL_MS = 30 * 60 * 1000;
export const UPDATE_DISMISSED_KEY = 'badminton-update-dismissed';

/** Numeric semver-ish compare: is `candidate` newer than `current`? */
export function isNewerVersion(candidate: string, current: string): boolean {
  const parse = (v: string) =>
    v.replace(/^v/, '').split('.').map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  }
  return false;
}

/**
 * Fetch the deployed version.json (emitted at build time, never
 * precached) and return its version when it is newer than the running
 * bundle, otherwise null. Any failure (offline, 404 on old deploys)
 * is silently "no update known".
 */
export async function fetchNewerVersion(
  currentVersion: string,
  fetchFn: typeof fetch = fetch,
  baseUrl: string = import.meta.env.BASE_URL ?? '/',
): Promise<string | null> {
  try {
    const response = await fetchFn(`${baseUrl}version.json`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { version?: unknown };
    if (typeof data.version !== 'string') return null;
    return isNewerVersion(data.version, currentVersion) ? data.version : null;
  } catch {
    return null;
  }
}

/** Dismissal lasts for the browser session, per version. */
export function isUpdateDismissed(version: string | null): boolean {
  try {
    if (sessionStorage.getItem(UPDATE_DISMISSED_KEY) === (version ?? 'pending')) return true;
    return (
      version !== null &&
      sessionStorage.getItem(UPDATE_DISMISSED_KEY) === 'pending'
    );
  } catch {
    return false;
  }
}

export function dismissUpdate(version: string | null): void {
  try {
    // 'pending' covers a waiting worker whose version is not known yet,
    // so the banner does not pop back when version.json answers later.
    sessionStorage.setItem(UPDATE_DISMISSED_KEY, version ?? 'pending');
  } catch {
    // Private mode: dismissal just lasts until the prompt unmounts.
  }
}
