import { SyncStatus } from '../hooks/useFirebaseSync';

interface SyncStatusIndicatorProps {
  status: SyncStatus;
  /** Compact variant: small dot + tooltip only, no inline label */
  compact?: boolean;
}

const statusConfig: Record<SyncStatus, { color: string; label: string; dot: string }> = {
  synced: { color: 'text-green-600 dark:text-green-400', label: 'Synced', dot: 'bg-green-500' },
  syncing: { color: 'text-amber-600 dark:text-amber-400', label: 'Syncing...', dot: 'bg-amber-500 animate-pulse' },
  disconnected: { color: 'text-red-500 dark:text-red-400', label: 'Disconnected', dot: 'bg-red-500' },
  offline: { color: 'text-slate-400 dark:text-slate-500', label: 'Local only', dot: 'bg-slate-400' },
};

export function getSyncStatusLabel(status: SyncStatus) {
  return statusConfig[status].label;
}

export function SyncStatusIndicator({ status, compact = false }: SyncStatusIndicatorProps) {
  const config = statusConfig[status];

  if (compact) {
    return (
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${config.dot}`}
        title={config.label}
        aria-label={`Sync: ${config.label}`}
      />
    );
  }

  return (
    <div className={`flex items-center gap-1.5 text-xs ${config.color}`}>
      <span className={`w-2 h-2 rounded-full ${config.dot}`} />
      <span className="font-medium">{config.label}</span>
    </div>
  );
}
