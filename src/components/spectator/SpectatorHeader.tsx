import type { ReactNode } from 'react';
import { ArrowLeft, Bell, CalendarDays, MapPin, Maximize, Minimize, RefreshCw, Share2, ShieldCheck } from 'lucide-react';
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
  /** 'registration' drops the alerts toggle and the meta chips (the landing shows its own key facts). */
  variant?: 'hub' | 'registration';
  /** Stat tiles / progress under the title block. */
  children?: ReactNode;
  /** False before the event starts: the connection pill then never says "Live". */
  eventLive?: boolean;
  /** Hall display mode (fullscreen + wake-lock + larger cards); hub only. */
  displayMode?: boolean;
  onToggleDisplayMode?: () => void;
}

const iconButton = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800';
const metaChip = 'inline-flex max-w-full items-center gap-1.5 rounded-lg border border-primary-100 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';

/** Teal-tinted hero band: utility bar (club, live pill, actions), a modest title and meta chips. */
export function SpectatorHeader({
  title, venue, dateLabel, statusLabel, logoSrc, clubName, syncStatus, updatedAt,
  onShare, organizerHref, alertsOpen, onToggleAlerts, onRefresh, refreshing, variant = 'hub', children, eventLive = true, displayMode = false, onToggleDisplayMode,
}: SpectatorHeaderProps) {
  const sync = syncPresentation(syncStatus, eventLive && variant !== 'registration');
  const SyncIcon = sync.Icon;
  const isHub = variant === 'hub';
  return (
    <header className="border-b border-primary-100 bg-primary-50 dark:border-slate-800 dark:bg-slate-950" data-testid="spectator-header">
      <div className="sp-safe-band bg-primary-600" aria-hidden="true" />
      <div className="mx-auto max-w-7xl px-3 sm:px-4 2xl:max-w-[96rem]">
        <div className="flex h-16 items-center gap-2">
          <img src={logoSrc} alt="" className={`h-8 w-8 shrink-0 rounded-full object-cover ring-1 ring-primary-200 ${organizerHref ? 'max-sm:hidden' : ''}`} />
          <span className="hidden min-w-0 flex-1 truncate text-sm font-semibold text-primary-900 sm:block dark:text-slate-100">{clubName}</span>
          <span className="flex-1 sm:hidden" />
          <span
            role="status"
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold ${sync.className}`}
          >
            <SyncIcon size={13} aria-hidden="true" className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
            {sync.label}
            <span className="hidden tabular-nums opacity-80 sm:inline">{updatedAt} Stockholm</span>
          </span>
          <button
            type="button"
            onClick={onShare}
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-primary-700 px-3 text-sm font-semibold text-white transition-colors hover:bg-primary-800"
          >
            <Share2 size={15} aria-hidden="true" />
            Share
          </button>
          {isHub && (
            <button
              type="button"
              onClick={onToggleAlerts}
              aria-label="Alerts"
              aria-pressed={alertsOpen}
              className={`${iconButton} ${alertsOpen ? '!border-primary-700 !bg-primary-700 !text-white' : ''}`}
            >
              <Bell size={16} aria-hidden="true" />
            </button>
          )}
          {isHub && onToggleDisplayMode && (
            <button
              type="button"
              onClick={onToggleDisplayMode}
              aria-label={displayMode ? 'Exit display mode' : 'Display mode'}
              aria-pressed={displayMode}
              title={displayMode ? 'Exit display mode' : 'Display mode — fullscreen for a hall tablet/TV'}
              className={`${iconButton} ${displayMode ? '!border-primary-700 !bg-primary-700 !text-white' : ''}`}
              data-testid="display-mode-toggle"
            >
              {displayMode ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
            </button>
          )}
          <button type="button" onClick={onRefresh} aria-label="Refresh" className={iconButton}>
            <RefreshCw size={16} aria-hidden="true" className={refreshing ? 'animate-spin' : ''} />
          </button>
          {organizerHref && (
            <a
              href={organizerHref}
              aria-label="Organizer view"
              title="Organizer view"
              className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span className="hidden md:inline">Organizer view</span>
            </a>
          )}
        </div>

        <div className="pb-4 pt-1 sm:pb-5">
          <p className="mb-1 truncate text-xs font-semibold uppercase tracking-wider text-primary-800 sm:hidden dark:text-primary-300">{clubName}</p>
          <h1 className="line-clamp-2 text-2xl font-bold leading-tight text-slate-950 sm:text-3xl dark:text-white">{title}</h1>
          {isHub && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {venue && (
              <span className={metaChip}>
                <MapPin size={13} aria-hidden="true" className="shrink-0 text-primary-700 dark:text-primary-300" />
                <span className="truncate">{venue}</span>
              </span>
            )}
            {dateLabel && (
              <span className={metaChip}>
                <CalendarDays size={13} aria-hidden="true" className="shrink-0 text-primary-700 dark:text-primary-300" />
                {dateLabel}
              </span>
            )}
            <span className={metaChip}>
              <ShieldCheck size={13} aria-hidden="true" className="shrink-0 text-primary-700 dark:text-primary-300" />
              {statusLabel}
            </span>
          </div>
          )}
          {children}
        </div>
      </div>
    </header>
  );
}
