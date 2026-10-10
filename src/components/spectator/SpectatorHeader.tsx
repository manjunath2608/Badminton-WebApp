import type { ReactNode } from 'react';
import { ArrowLeft, Bell, CalendarDays, MapPin, RefreshCw, Share2, ShieldCheck } from 'lucide-react';
import type { SyncStatus } from '../../hooks/useFirebaseSync';
import { syncPresentation } from './syncPresentation';

interface SpectatorHeaderProps {
  title: string;
  venue?: string;
  dateLabel?: string;
  statusLabel: string;
  logoSrc: string;
  clubName: string;
  syncStatus: SyncStatus;
  /** Preformatted "last updated" clock text. */
  updatedAt: string;
  onShare: () => void;
  /** Present only for roles that may open the organizer dashboard. */
  organizerHref?: string;
  alertsOpen: boolean;
  onToggleAlerts: () => void;
  onRefresh: () => void;
  refreshing: boolean;
  /** Compact summary under the chips (teams / groups / progress). */
  children?: ReactNode;
}

const iconButton = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
const metaChip = 'inline-flex max-w-full items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300';

/** Thin top bar (club, live indicator, actions) plus a compact title block. */
export function SpectatorHeader({
  title, venue, dateLabel, statusLabel, logoSrc, clubName, syncStatus, updatedAt,
  onShare, organizerHref, alertsOpen, onToggleAlerts, onRefresh, refreshing, children,
}: SpectatorHeaderProps) {
  const sync = syncPresentation(syncStatus);
  const SyncIcon = sync.Icon;
  return (
    <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950" data-testid="spectator-header">
      <div className="mx-auto max-w-7xl px-3 sm:px-4">
        <div className="flex h-12 items-center gap-2">
          <img src={logoSrc} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
          <span className="hidden min-w-0 flex-1 truncate text-sm font-semibold text-slate-800 sm:block dark:text-slate-100">{clubName}</span>
          <span className="flex-1 sm:hidden" />
          <span
            role="status"
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold ${sync.className}`}
          >
            <SyncIcon size={13} aria-hidden="true" className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
            {sync.label}
            <span className="hidden tabular-nums opacity-80 sm:inline">{updatedAt}</span>
          </span>
          <button
            type="button"
            onClick={onShare}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-primary-300 bg-primary-50 px-2.5 text-sm font-semibold text-primary-800 transition-colors hover:bg-primary-100 dark:border-primary-700 dark:bg-primary-900/30 dark:text-primary-200"
          >
            <Share2 size={15} aria-hidden="true" />
            Share
          </button>
          <button
            type="button"
            onClick={onToggleAlerts}
            aria-label="Alerts"
            aria-pressed={alertsOpen}
            className={`${iconButton} ${alertsOpen ? '!border-primary-300 !bg-primary-50 !text-primary-800' : ''}`}
          >
            <Bell size={16} aria-hidden="true" />
          </button>
          <button type="button" onClick={onRefresh} aria-label="Refresh" className={iconButton}>
            <RefreshCw size={16} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
          </button>
          {organizerHref && (
            <a
              href={organizerHref}
              aria-label="Organizer view"
              title="Organizer view"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span className="hidden md:inline">Organizer view</span>
            </a>
          )}
        </div>

        <div className="pb-3 pt-0.5">
          <p className="mb-0.5 truncate text-xs font-medium text-slate-600 sm:hidden dark:text-slate-400">{clubName}</p>
          <h1 className="line-clamp-2 text-lg font-bold leading-snug text-slate-950 sm:text-xl lg:text-2xl dark:text-white">{title}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {venue && (
              <span className={metaChip}>
                <MapPin size={12} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{venue}</span>
              </span>
            )}
            {dateLabel && (
              <span className={metaChip}>
                <CalendarDays size={12} aria-hidden="true" className="shrink-0" />
                {dateLabel}
              </span>
            )}
            <span className={metaChip}>
              <ShieldCheck size={12} aria-hidden="true" className="shrink-0" />
              {statusLabel}
            </span>
          </div>
          {children}
        </div>
      </div>
    </header>
  );
}
