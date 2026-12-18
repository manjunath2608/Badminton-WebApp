import { Component, ReactNode } from 'react';
import { reportClientError } from '../utils/clientErrorReporting';

/**
 * Clear app localStorage, but never the persisted pending sync writes:
 * those are unsynced edits (possibly the only copy of offline scores) and
 * must survive a panicked "clear local data" so they can replay on restart.
 */
export function clearBadmintonLocalData(storage: Storage): string[] {
  const removed: string[] = [];
  // Enumerate via length/key(): Object.keys(storage) does not reliably list
  // stored keys across browsers/jsdom.
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key) keys.push(key);
  }
  keys.forEach((key) => {
    if (!key.startsWith('badminton-')) return;
    if (key.startsWith('badminton-pending-sync-writes')) return;
    storage.removeItem(key);
    removed.push(key);
  });
  return removed;
}

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

const RELOAD_FLAG = 'chunk-reload-attempted';

function isChunkLoadError(err: Error | null): boolean {
  if (!err) return false;
  if (err.name === 'ChunkLoadError') return true;
  const m = err.message || '';
  return (
    m.includes('Failed to fetch dynamically imported module') ||
    m.includes('Importing a module script failed') ||
    m.includes('error loading dynamically imported module') ||
    m.includes('Loading chunk')
  );
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    // For stale-chunk errors, kick off a hard reload before we even render
    // the fallback (sessionStorage flag prevents infinite loops).
    if (isChunkLoadError(error) && typeof window !== 'undefined') {
      try {
        if (!sessionStorage.getItem(RELOAD_FLAG)) {
          sessionStorage.setItem(RELOAD_FLAG, '1');
          window.location.reload();
        }
      } catch { /* ignore */ }
    }
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
    // Stale-chunk errors self-heal via reload; reporting them is just noise.
    if (!isChunkLoadError(error)) {
      reportClientError({ source: 'error-boundary', error });
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleClearAndReset = () => {
    // Clear local data and reload, preserving unsynced pending writes.
    clearBadmintonLocalData(localStorage);
    window.location.hash = '#/';
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-900 p-6">
          <div className="max-w-md w-full text-center">
            <div className="text-4xl mb-4">🏸</div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-2">
              Something went wrong
            </h1>
            <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">
              An error occurred while loading this page. This may be due to a data sync issue.
            </p>
            {this.state.error && (
              <pre className="text-xs text-left bg-slate-100 dark:bg-slate-800 text-red-600 dark:text-red-400 p-3 rounded-lg mb-4 overflow-auto max-h-32">
                {this.state.error.message}
              </pre>
            )}
            <div className="flex gap-3 justify-center">
              <button
                onClick={this.handleReset}
                className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-medium"
              >
                Try Again
              </button>
              <button
                onClick={() => { window.location.hash = '#/'; this.handleReset(); }}
                className="px-4 py-2 bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-300 dark:hover:bg-slate-600 text-sm font-medium"
              >
                Go Home
              </button>
            </div>
            <button
              onClick={this.handleClearAndReset}
              className="mt-4 text-xs text-slate-400 hover:text-red-500 underline"
            >
              Clear local data &amp; restart (unsynced changes are kept)
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
