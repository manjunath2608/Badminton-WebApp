import { SyncStatus } from '../hooks/useFirebaseSync';
import { getSyncStatusLabel } from '../utils/syncStatus';

interface SyncStatusIndicatorProps {
  status: SyncStatus;
  /** Compact variant: small dot + tooltip only, no inline label */
  compact?: boolean;
}

const statusConfig: Record<SyncStatus, { color: string; dot: string }> = {
  synced: { color: 'text-green-600 dark:text-green-400', dot: 'bg-green-500' },
  syncing: { color: 'text-amber-600 dark:text-amber-400', dot: 'bg-amber-500 animate-pulse' },
  disconnected: { color: 'text-red-500 dark:text-red-400', dot: 'bg-red-500' },
  offline: { color: 'text-slate-400 dark:text-slate-500', dot: 'bg-slate-400' },
};

export function SyncStatusIndicator({ status, compact = false }: SyncStatusIndicatorProps) {
  const config = statusConfig[status];
  const label = getSyncStatusLabel(status);

  if (compact) {
    return (
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${config.dot}`}
        title={label}
        aria-label={`Sync: ${label}`}
      />
    );
  }

  return (
    <div className={`flex items-center gap-1.5 text-xs ${config.color}`}>
      <span className={`w-2 h-2 rounded-full ${config.dot}`} />
      <span className="font-medium">{label}</span>
    </div>
  );
}
