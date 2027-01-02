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

export const UPDATE_ATTEMPT_KEY = 'badminton-update-reloaded';
export const UPDATE_ESCALATED_KEY = 'badminton-update-escalated';

/**
 * How long a Refresh attempt stays "owed". An attempt only matters
 * across the one reload it caused; without an expiry, a 'pending'
 * attempt (waiting worker, version unknown) could never be recognised
 * as succeeded and would auto-escalate on some later deploy — a reload
 * nobody asked for, possibly mid-score. Legacy values without a
 * timestamp are treated as expired for the same reason.
 */
export const UPDATE_ATTEMPT_TTL_MS = 10 * 60 * 1000;

/** Remember which version a Refresh tap was trying to reach, and when. */
export function recordUpdateAttempt(version: string | null, now: number = Date.now()): void {
  try {
    sessionStorage.setItem(UPDATE_ATTEMPT_KEY, `${version ?? 'pending'}@${now}`);
  } catch {
    // Private mode: escalation just cannot persist across the reload.
  }
}

/**
 * After a Refresh reload, did we actually land on the new version?
 * Returns the target still owed (newer than the running bundle, or
 * 'pending' when the waiting worker's version was unknown), or null
 * when there is no outstanding attempt / it succeeded / it expired.
 */
export function pendingUpdateTarget(
  currentVersion: string,
  now: number = Date.now(),
): string | null {
  try {
    const raw = sessionStorage.getItem(UPDATE_ATTEMPT_KEY);
    if (!raw) return null;
    const [target, stamp] = raw.split('@');
    const at = Number(stamp);
    if (!target || !Number.isFinite(at) || now - at > UPDATE_ATTEMPT_TTL_MS) return null;
    if (target === 'pending') return target;
    return isNewerVersion(target, currentVersion) ? target : null;
  } catch {
    return null;
  }
}

export function clearUpdateAttempt(): void {
  try {
    sessionStorage.removeItem(UPDATE_ATTEMPT_KEY);
    sessionStorage.removeItem(UPDATE_ESCALATED_KEY);
  } catch {
    // ignore
  }
}

/** Auto-escalation runs at most once per target version per session. */
export function markUpdateEscalated(version: string): boolean {
  try {
    if (sessionStorage.getItem(UPDATE_ESCALATED_KEY) === version) return false;
    sessionStorage.setItem(UPDATE_ESCALATED_KEY, version);
    return true;
  } catch {
    return true;
  }
}

/**
 * Nuclear option: unregister every service worker and delete every
 * cache, so the next navigation must fetch the fresh shell from the
 * network. The PWA reinstalls its worker and precache on that load;
 * only the offline cache is rebuilt, no user data lives in Cache
 * Storage (Firebase/localStorage are untouched).
 */
export async function clearServiceWorkerAndCaches(
  serviceWorker: Pick<ServiceWorkerContainer, 'getRegistrations'> | undefined =
    typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined,
  cacheStorage: Pick<CacheStorage, 'keys' | 'delete'> | undefined =
    typeof caches !== 'undefined' ? caches : undefined,
): Promise<void> {
  const jobs: Promise<unknown>[] = [];
  if (serviceWorker) {
    jobs.push(
      serviceWorker
        .getRegistrations()
        .then((registrations) =>
          Promise.all(registrations.map((registration) => registration.unregister())),
        ),
    );
  }
  if (cacheStorage) {
    jobs.push(
      cacheStorage
        .keys()
        .then((keys) => Promise.all(keys.map((key) => cacheStorage.delete(key)))),
    );
  }
  await Promise.allSettled(jobs);
}
