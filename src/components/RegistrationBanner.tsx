import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, Lock } from 'lucide-react';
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

export function RegistrationBanner({ tournament, variant = 'banner' }: RegistrationBannerProps) {
  const state = useRegistrationWindow(tournament);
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

  let title = 'Register your team';
  let detail = 'Registration is open. Organizers approve each team before it appears in the event.';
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

  return (
    <section
      aria-label="Team registration"
      data-stage={stage}
      data-phase={state.phase}
      className={`reg-banner flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4 ${stageStyles[stage]}`}
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-1.5 flex h-3 w-3 items-center justify-center" aria-hidden="true">
          {state.phase === 'before_open' ? (
            <CalendarClock size={14} />
          ) : state.phase === 'closed' ? (
            <Lock size={13} />
          ) : (
            <span className="reg-pulse" data-stage={stage} />
          )}
        </span>
        <div className="min-w-0">
          <h2 className="text-sm font-black sm:text-base">{title}</h2>
          <p className="mt-0.5 text-xs font-semibold opacity-80 sm:text-sm">{detail}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-3">
        {isOpen && remaining !== null && (
          <span
            data-testid="registration-countdown"
            className={`text-sm font-black tabular-nums sm:text-base ${countdownStyles[stage]}`}
          >
            Closes in {formatCountdown(remaining)}
          </span>
        )}
        {isOpen && variant === 'banner' && (
          <Link
            to={joinPath}
            className="inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-primary-900/20 transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
          >
            Register your team <ArrowRight size={15} />
          </Link>
        )}
      </div>

      {/* Coarse, polite announcements only; the visible countdown is not live. */}
      <p className="sr-only" role="status" aria-live="polite">
        {isOpen ? announcement : state.phase === 'closed' ? coarseAnnouncement(0) : ''}
      </p>
    </section>
  );
}
