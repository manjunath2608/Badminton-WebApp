import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { APP_VERSION } from '../version';
import {
  UPDATE_CHECK_INTERVAL_MS,
  clearServiceWorkerAndCaches,
  clearUpdateAttempt,
  dismissUpdate,
  fetchNewerVersion,
  isUpdateDismissed,
  markUpdateEscalated,
  pendingUpdateTarget,
  recordUpdateAttempt,
} from '../utils/appUpdate';

type UpdateSW = (reloadPage?: boolean) => Promise<void>;

export interface UpdatePromptDeps {
  /** Register the service worker; resolves to the update-and-reload fn. */
  register?: (callbacks: {
    onNeedRefresh: () => void;
    onRegistered: (registration: ServiceWorkerRegistration | undefined) => void;
  }) => Promise<UpdateSW>;
  /** Returns a newer deployed version, or null. */
  checkVersion?: () => Promise<string | null>;
  reload?: () => void;
  /** Cache-busting reload used after clearing the worker/caches. */
  hardReload?: () => void;
  serviceWorker?: Pick<ServiceWorkerContainer, 'addEventListener'>;
  /** Nuclear fallback: unregister workers + delete caches. */
  clearServiceWorker?: () => Promise<void>;
  currentVersion?: string;
  refreshTimeoutMs?: number;
  /** How long Refresh waits for a still-downloading update to install. */
  installTimeoutMs?: number;
  checkIntervalMs?: number;
}

async function defaultRegister(callbacks: {
  onNeedRefresh: () => void;
  onRegistered: (registration: ServiceWorkerRegistration | undefined) => void;
}): Promise<UpdateSW> {
  const { registerSW } = await import('virtual:pwa-register');
  return registerSW({
    immediate: true,
    onNeedRefresh: callbacks.onNeedRefresh,
    onRegisteredSW: (_swUrl, registration) => callbacks.onRegistered(registration),
  });
}

/** Resolve to `fallback` if `promise` has not settled within `ms`. */
function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), ms)),
  ]);
}

/**
 * Wait (briefly) for a waiting worker to appear after registration.update().
 * Polling covers browsers where updatefound/statechange are unreliable.
 */
async function waitForWaitingWorker(
  registration: ServiceWorkerRegistration,
  ms: number,
): Promise<ServiceWorker | null> {
  const deadline = Date.now() + ms;
  for (;;) {
    if (registration.waiting) return registration.waiting;
    if (Date.now() >= deadline) return null;
    await new Promise((resolve) => window.setTimeout(resolve, 200));
  }
}

/**
 * "New version available" banner. Appears when a deploy is waiting
 * (service worker) or version.json reports a newer release; checks on
 * load, when the tab regains focus/visibility, and every 30 minutes.
 *
 * Refresh is staged, because a plain reload is answered by the OLD
 * worker's navigation fallback with the precached old shell (that is
 * how v2.12.2 Refresh landed back on v2.12.2 and re-showed the banner):
 * 1. registration.update(), wait for the waiting worker, post
 *    SKIP_WAITING (the generated worker does listen for it), reload on
 *    controllerchange.
 * 2. If any of that stalls (iOS), unregister the worker and delete
 *    all caches, then cache-busting reload — the next navigation has
 *    no worker to serve the stale shell, so it must fetch fresh.
 * 3. The attempt target is kept in sessionStorage; if a reload still
 *    lands on the old version, the next load auto-escalates to step 2
 *    once, without the user tapping Refresh again.
 *
 * The banner can appear (version.json) well before the new worker has
 * downloaded — measured locally: banner at ~0.5s, waiting worker at
 * ~2.7s on localhost, longer on a phone. Refresh therefore waits for
 * an installing worker to finish (installTimeoutMs) instead of giving
 * up after a few seconds and escalating to the nuclear path, and the
 * banner says "Downloading update…" until a waiting worker exists.
 *
 * Dismissal lasts the session — nothing reloads on its own unless the
 * user already tapped Refresh for that version, so nobody loses a
 * score or a half-filled form.
 */
export function UpdatePrompt({ deps }: { deps?: UpdatePromptDeps } = {}) {
  const [newVersion, setNewVersion] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const registrationReadyRef = useRef<Promise<void> | null>(null);
  const lastCheckRef = useRef(0);
  const reloadingRef = useRef(false);

  const register = deps?.register ?? defaultRegister;
  const currentVersion = deps?.currentVersion ?? APP_VERSION;
  const checkVersion = deps?.checkVersion ?? (() => fetchNewerVersion(currentVersion));
  const reload = deps?.reload ?? (() => window.location.reload());
  const hardReload =
    deps?.hardReload ??
    (() => {
      const { pathname, hash } = window.location;
      window.location.replace(`${pathname}?refresh=${Date.now()}${hash}`);
    });
  const clearServiceWorker = deps?.clearServiceWorker ?? (() => clearServiceWorkerAndCaches());
  const refreshTimeoutMs = deps?.refreshTimeoutMs ?? 10_000;
  const installTimeoutMs = deps?.installTimeoutMs ?? 60_000;
  const intervalMs = deps?.checkIntervalMs ?? UPDATE_CHECK_INTERVAL_MS;

  const reloadOnce = useCallback(
    (hard = false) => {
      if (reloadingRef.current) return;
      reloadingRef.current = true;
      if (hard) hardReload();
      else reload();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  /** Step 2: clear worker + caches (bounded), then hard reload. */
  const escalate = useCallback(async () => {
    if (reloadingRef.current) return;
    await withTimeout(clearServiceWorker(), refreshTimeoutMs, undefined);
    reloadOnce(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const check = useCallback(async () => {
    const now = Date.now();
    if (now - lastCheckRef.current < 60_000) return;
    lastCheckRef.current = now;
    try {
      // Registration is async (dynamic import); without this await the
      // first check ran before registrationRef was set, so update()
      // never started the download and only version.json fired.
      if (registrationReadyRef.current) {
        await withTimeout(registrationReadyRef.current, refreshTimeoutMs, undefined);
      }
      await registrationRef.current?.update();
    } catch {
      // Offline: the version check below will fail quietly too.
    }
    const version = await checkVersion();
    if (version) {
      // A previous Refresh (unknown-version waiting worker) landed old:
      // escalate automatically instead of showing the banner again.
      if (pendingUpdateTarget(currentVersion) === 'pending' && markUpdateEscalated(version)) {
        recordUpdateAttempt(version);
        void escalate();
        return;
      }
      setNewVersion(version);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!deps && !import.meta.env.PROD) return;
    // Step 3: a Refresh reload that landed on the old version.
    const owed = pendingUpdateTarget(currentVersion);
    if (owed && owed !== 'pending') {
      if (markUpdateEscalated(owed)) {
        void escalate();
        return;
      }
    } else if (!owed) {
      // No attempt, or it succeeded (running version caught up): tidy
      // the flags so the banner cannot loop after a good update.
      clearUpdateAttempt();
    }
    let cancelled = false;
    registrationReadyRef.current = register({
      onNeedRefresh: () => {
        if (!cancelled) setWaiting(true);
      },
      onRegistered: (registration) => {
        registrationRef.current = registration;
        if (registration?.waiting && navigator.serviceWorker?.controller) {
          setWaiting(true);
        }
      },
    }).then(() => undefined).catch(() => {
      // No service worker (unsupported/in-app browser): the
      // version.json check below still catches new deploys.
    });

    const initial = window.setTimeout(() => void check(), 0);
    const timer = window.setInterval(() => void check(), intervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const available = waiting || newVersion !== null;
  if (!available || hidden || isUpdateDismissed(newVersion)) return null;

  const dismiss = () => {
    dismissUpdate(newVersion);
    setHidden(true);
  };

  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    recordUpdateAttempt(newVersion);
    void (async () => {
      const registration = registrationRef.current;
      if (registration) {
        await withTimeout(registration.update(), refreshTimeoutMs, undefined);
        // The banner may have beaten the download: if a worker is
        // still installing, wait for it to finish rather than
        // escalating. Only when nothing is installing (and nothing
        // appears within a short grace) is the nuclear path needed.
        let waitingWorker = registration.waiting;
        if (!waitingWorker && registration.installing) {
          waitingWorker = await waitForWaitingWorker(registration, installTimeoutMs);
        }
        if (!waitingWorker && !registration.installing) {
          waitingWorker = await waitForWaitingWorker(
            registration,
            Math.min(1000, refreshTimeoutMs),
          );
        }
        if (waitingWorker) {
          const sw = deps?.serviceWorker ?? navigator.serviceWorker;
          const controlled = new Promise<boolean>((resolve) => {
            sw?.addEventListener('controllerchange', () => resolve(true), { once: true });
            window.setTimeout(() => resolve(false), refreshTimeoutMs);
          });
          waitingWorker.postMessage({ type: 'SKIP_WAITING' });
          if (await controlled) {
            reloadOnce();
            return;
          }
        }
      }
      // No waiting worker, or it never took control: only clearing the
      // worker/caches guarantees the reload is not the old shell again.
      await escalate();
    })();
  };
  return (
    <div
      role="region"
      aria-label="New version available"
      className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg shadow-slate-900/10 backdrop-blur lg:bottom-6 dark:border-slate-700 dark:bg-slate-900/95"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white">
        <RefreshCw size={18} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
      </span>
      <p className="min-w-0 flex-1 text-sm leading-5 text-slate-700 dark:text-slate-200">
        <strong className="font-bold text-slate-950 dark:text-slate-50">
          New version available{newVersion ? ` (v${newVersion})` : ''}
        </strong>
        <span className="block text-slate-500 dark:text-slate-400">
          {waiting
            ? 'Refresh to get the latest Shuttle Smashers.'
            : 'Downloading update… Refresh will finish it.'}
        </span>
      </p>
      <button
        type="button"
        onClick={refresh}
        disabled={refreshing}
        className="shrink-0 rounded-lg bg-primary-600 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-60"
      >
        {refreshing ? 'Refreshing…' : 'Refresh'}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss update prompt"
        className="shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-slate-800"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
