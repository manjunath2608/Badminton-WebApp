import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, ChevronDown, ChevronUp, Lock } from 'lucide-react';
import type { Tournament } from '../types';
import { useRegistrationWindow } from '../hooks/useRegistrationWindow';
import {
  coarseAnnouncement,
  formatCountdown,
  formatStockholmDateTime,
  getCountdownStage,
  type CountdownStage,
} from '../utils/registrationWindow';

interface RegistrationBannerProps {
  tournament: Tournament;
  /** 'banner' shows the call-to-action button; 'compact' is a status strip for the form page. */
  variant?: 'banner' | 'compact';
  /** Replaces the "Register your team" title while registration is open (the landing has its own button). */
  openHeading?: string;
}

const stageStyles: Record<CountdownStage, string> = {
  calm: 'border-primary-200 bg-primary-50 text-primary-950',
  approaching: 'border-amber-200 bg-amber-50 text-amber-950',
  imminent: 'border-orange-300 bg-orange-50 text-orange-950',
  urgent: 'border-red-300 bg-red-50 text-red-950',
  closed: 'border-slate-200 bg-slate-50 text-slate-700',
};

const countdownStyles: Record<CountdownStage, string> = {
  calm: 'text-primary-800',
  approaching: 'text-amber-800',
  imminent: 'text-orange-800',
  urgent: 'text-red-700',
  closed: 'text-slate-500',
};

export function RegistrationBanner({ tournament, variant = 'banner', openHeading }: RegistrationBannerProps) {
  const state = useRegistrationWindow(tournament);
  const [collapsed, setCollapsed] = useState(false);
  const hasWindow = !!(state?.deadlineAt || state?.opensAt);
  const remaining = state?.phase === 'open' ? state.msUntilClose : null;
  // The string only changes at coarse buckets, so the live region stays quiet.
  const announcement = remaining !== null ? coarseAnnouncement(remaining) : '';

  if (!state) return null;
  // Past registration with no configured window: keep the page as it was.
  if (state.phase === 'closed' && state.closedReason === 'status' && !hasWindow) return null;

  const joinPath = `/tournament/${tournament.parentTournamentId || tournament.id}/join`;
  const stage: CountdownStage = state.phase === 'open' ? getCountdownStage(remaining) : state.phase === 'closed' ? 'closed' : 'calm';
  const isOpen = state.phase === 'open';

  let title = openHeading ?? 'Register your team';
  let detail = 'Registration is open. Sign up below and your team will be added to the event.';
  if (state.phase === 'before_open') {
    title = 'Registration opens soon';
    detail = `Opens ${formatStockholmDateTime(state.opensAt)}`;
  } else if (state.phase === 'closed') {
    title = 'Registration closed';
    detail = state.closedReason === 'deadline'
      ? `Closed ${formatStockholmDateTime(state.deadlineAt)}`
      : 'Teams can no longer register for this event.';
  } else if (state.deadlineAt) {
    detail = `Closes ${formatStockholmDateTime(state.deadlineAt)}`;
  }

  const closed = state.phase === 'closed';
  const collapsible = variant === 'banner' && !closed;
  const showMore = !collapsible || !collapsed;

  return (
    <section
      aria-label="Team registration"
      data-stage={stage}
      data-phase={state.phase}
      className={`reg-banner rounded-lg border px-3 py-2 ${stageStyles[stage]}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="flex h-3 w-3 shrink-0 items-center justify-center" aria-hidden="true">
          {state.phase === 'before_open' ? (
            <CalendarClock size={14} />
          ) : closed ? (
            <Lock size={13} />
          ) : (
            <span className="reg-pulse" data-stage={stage} />
          )}
        </span>
        <div className={`min-w-0 flex-1 ${closed ? 'flex flex-wrap items-baseline gap-x-2' : ''}`}>
          <h2 className="text-sm font-semibold">{title}</h2>
          {showMore && <p className={`text-xs opacity-90 ${closed ? '' : 'mt-0.5'}`}>{detail}</p>}
        </div>

        {isOpen && remaining !== null && (
          <span
            data-testid="registration-countdown"
            className={`shrink-0 text-sm font-bold tabular-nums ${countdownStyles[stage]}`}
          >
            Closes in {formatCountdown(remaining)}
          </span>
        )}
        {collapsible && (
          <button
            type="button"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Show registration details' : 'Hide registration details'}
            onClick={() => setCollapsed((value) => !value)}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            {collapsed ? <ChevronDown size={16} aria-hidden="true" /> : <ChevronUp size={16} aria-hidden="true" />}
          </button>
        )}
        {isOpen && variant === 'banner' && showMore && (
          <Link
            to={joinPath}
            className="inline-flex h-9 w-full items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-primary-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2 sm:w-auto"
          >
            Register your team <ArrowRight size={15} />
          </Link>
        )}
      </div>

      {/* Coarse, polite announcements only; the visible countdown is not live. */}
      <p className="sr-only" role="status" aria-live="polite">
        {isOpen ? announcement : closed ? coarseAnnouncement(0) : ''}
      </p>
    </section>
  );
}
