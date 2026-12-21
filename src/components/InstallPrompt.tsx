import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

export const INSTALL_DISMISSED_KEY = 'badminton-install-dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function dismissedBefore(): boolean {
  try {
    return localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Unobtrusive "install the app" banner. Only appears when the browser
 * offers installation (beforeinstallprompt, Chromium/Android), the app
 * is not already installed, and the user has not dismissed it before —
 * dismissal is remembered. iOS Safari has no install prompt API, so
 * nothing shows there rather than nagging with instructions.
 */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (isStandalone() || dismissedBefore()) return;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setHidden(true);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!deferred || hidden) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    } catch {
      // Private mode: just hide for this visit.
    }
    setHidden(true);
  };

  const install = async () => {
    setHidden(true);
    try {
      await deferred.prompt();
      await deferred.userChoice;
    } catch {
      // Prompt refused/unavailable: stay hidden, no nagging.
    }
    setDeferred(null);
  };

  return (
    <div
      role="region"
      aria-label="Install Shuttle Smashers"
      className="fixed inset-x-3 bottom-20 z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg shadow-slate-900/10 backdrop-blur lg:bottom-6 dark:border-slate-700 dark:bg-slate-900/95"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white">
        <Download size={18} aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 text-sm leading-5 text-slate-700 dark:text-slate-200">
        <strong className="font-bold text-slate-950 dark:text-slate-50">Install Shuttle Smashers</strong>
        <span className="block text-slate-500 dark:text-slate-400">
          Home-screen app, works courtside even on bad hall Wi-Fi.
        </span>
      </p>
      <button
        type="button"
        onClick={() => void install()}
        className="shrink-0 rounded-lg bg-primary-600 px-3 py-2 text-sm font-bold text-white transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        Install
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss install prompt"
        className="shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:hover:bg-slate-800"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
