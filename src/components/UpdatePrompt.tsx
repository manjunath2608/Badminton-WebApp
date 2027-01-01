import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { APP_VERSION } from '../version';
import {
  UPDATE_CHECK_INTERVAL_MS,
  dismissUpdate,
  fetchNewerVersion,
  isUpdateDismissed,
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
  /** Cache-busting reload used when the worker never takes control. */
  hardReload?: () => void;
  serviceWorker?: Pick<ServiceWorkerContainer, 'addEventListener'>;
  refreshTimeoutMs?: number;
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

/**
 * "New version available" banner. Appears when a deploy is waiting
 * (service worker) or version.json reports a newer release; checks on
 * load, when the tab regains focus/visibility, and every 30 minutes.
 * Refresh activates the waiting worker and reloads exactly once.
 * Later dismisses for the session — never auto-reloads, so nobody
 * loses a score or a half-filled form.
 */
export function UpdatePrompt({ deps }: { deps?: UpdatePromptDeps } = {}) {
  const [newVersion, setNewVersion] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const updateSWRef = useRef<UpdateSW | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(undefined);
  const lastCheckRef = useRef(0);

  const register = deps?.register ?? defaultRegister;
  const checkVersion = deps?.checkVersion ?? (() => fetchNewerVersion(APP_VERSION));
  const reload = deps?.reload ?? (() => window.location.reload());
  const hardReload =
    deps?.hardReload ??
    (() => {
      // Cache-bust the document while preserving the hash route, so a
      // stale shell/SW cannot serve the old bundle again.
      const { pathname, hash } = window.location;
      window.location.replace(`${pathname}?refresh=${Date.now()}${hash}`);
    });
  const refreshTimeoutMs = deps?.refreshTimeoutMs ?? 4000;
  const intervalMs = deps?.checkIntervalMs ?? UPDATE_CHECK_INTERVAL_MS;

  const check = useCallback(async () => {
    const now = Date.now();
    if (now - lastCheckRef.current < 60_000) return;
    lastCheckRef.current = now;
    try {
      await registrationRef.current?.update();
    } catch {
      // Offline: the version check below will fail quietly too.
    }
    const version = await checkVersion();
    if (version) setNewVersion(version);
    // checkVersion/register identities are stable enough for this banner;
    // re-running registration on every render would double-register.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!deps && !import.meta.env.PROD) return;
    let cancelled = false;
    void register({
      onNeedRefresh: () => {
        if (!cancelled) setWaiting(true);
      },
      onRegistered: (registration) => {
        registrationRef.current = registration;
        if (registration?.waiting && navigator.serviceWorker?.controller) {
          setWaiting(true);
        }
      },
    })
      .then((updateSW) => {
        updateSWRef.current = updateSW;
      })
      .catch(() => {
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
    // Exactly one reload, whichever path wins. The previous version
    // awaited updateSW(true), whose promise only settles on
    // controllerchange — on iOS Safari that event may never fire for a
    // waiting worker, so Refresh spun forever. Now every path races a
    // hard timeout fallback.
    let reloaded = false;
    const reloadOnce = (hard = false) => {
      if (reloaded) return;
      reloaded = true;
      try {
        sessionStorage.setItem('badminton-update-reloaded', newVersion ?? 'pending');
      } catch {
        // Private mode: the in-memory guard still prevents a double reload.
      }
      if (hard) hardReload();
      else reload();
    };
    const waitingWorker = registrationRef.current?.waiting;
    if (!waitingWorker && !waiting) {
      // Detected via version.json only — no waiting worker to activate,
      // so updateSW would hang or no-op. Reload straight away.
      reloadOnce();
      return;
    }
    const sw = deps?.serviceWorker ?? navigator.serviceWorker;
    sw?.addEventListener('controllerchange', () => reloadOnce(), { once: true });
    waitingWorker?.postMessage({ type: 'SKIP_WAITING' });
    if (updateSWRef.current) {
      // Fire and forget: it posts SKIP_WAITING and reloads on
      // controllerchange internally; never await it.
      void updateSWRef.current(true).catch(() => reloadOnce(true));
    }
    window.setTimeout(() => reloadOnce(true), refreshTimeoutMs);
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
          Refresh to get the latest Shuttle Smashers.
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
