import type { SyncStatus } from '../hooks/useFirebaseSync';

const syncStatusLabels: Record<SyncStatus, string> = {
  synced: 'Synced',
  syncing: 'Syncing...',
  disconnected: 'Disconnected',
  offline: 'Local only',
};

export function getSyncStatusLabel(status: SyncStatus) {
  return syncStatusLabels[status];
}
