import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import type { SyncStatus } from '../../hooks/useFirebaseSync';

export function syncPresentation(syncStatus: SyncStatus) {
  if (syncStatus === 'synced') {
    return {
      label: 'Live',
      Icon: Wifi,
      className: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-900/25 dark:text-emerald-300',
    };
  }
  if (syncStatus === 'syncing') {
    return {
      label: 'Updating',
      Icon: RefreshCw,
      className: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-900/25 dark:text-sky-300',
    };
  }
  return {
    label: 'Offline',
    Icon: WifiOff,
    className: 'border-red-300 bg-red-50 text-red-800 dark:border-red-800/60 dark:bg-red-900/25 dark:text-red-300',
  };
}
