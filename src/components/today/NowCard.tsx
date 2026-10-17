import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { buttonClasses } from '../common/buttonStyles';
import { TodayCard } from './TodayCard';
import type { TodayMatch } from './shared';

export interface NowCardProps {
  /** Up to two matches in progress. */
  live: TodayMatch[];
  /** Live matches that did not fit in `live`. */
  moreLive: number;
  /** The next playable match, shown only when nothing is live. */
  next?: TodayMatch;
  /** Name of the court `Start on ...` would use; the button is hidden without one. */
  startCourtName?: string;
  /** `canEditScores`: scorekeepers and up get the scoring / start buttons. */
  canScore: boolean;
  onStartNext?: () => void;
  /** Live page (court control). */
  liveTo: string;
  /** Current stage page, for the "round complete" state. */
  stageTo: string;
  stageLabel: string;
}

function Versus({ match }: { match: TodayMatch }) {
  return (
    <p className="type-body break-words font-semibold text-slate-900">
      {match.team1} <span className="font-normal text-slate-500">vs</span> {match.team2}
    </p>
  );
}

/**
 * "Now playing" for game day: up to two live matches with a 48px scoring button each; with nothing live,
 * the next playable match and a start button; with neither, a one-line "round complete" state.
 */
export function NowCard({ live, moreLive, next, startCourtName, canScore, onStartNext, liveTo, stageTo, stageLabel }: NowCardProps) {
  if (live.length > 0) {
    return (
      <TodayCard id="today-now" title="Now playing" tone="info">
        <div className="divide-y divide-sky-200/70">
          {live.map((match) => (
            <div key={match.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <div className="space-y-1">
                <Versus match={match} />
                <p className="type-caption flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge variant="live">Live</Badge>
                  <span>{match.courtName ?? 'No court yet'}</span>
                  {match.scoreLine && <span className="font-mono font-semibold text-slate-700">{match.scoreLine}</span>}
                </p>
              </div>
              <Link to={match.to} className={buttonClasses(canScore ? 'primary' : 'secondary', 'lg', 'w-full')}>
                {canScore ? 'Continue scoring' : 'View match'}
              </Link>
            </div>
          ))}
          {moreLive > 0 && (
            <Link to={liveTo} className="type-caption inline-flex min-h-11 items-center font-semibold text-primary-700 underline-offset-2 hover:underline">
              +{moreLive} more live: open Live
            </Link>
          )}
        </div>
      </TodayCard>
    );
  }

  if (next) {
    return (
      <TodayCard id="today-now" title="Up next" tone="info">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Versus match={next} />
            {next.meta && <p className="type-caption">{next.meta}</p>}
          </div>
          {canScore && startCourtName && onStartNext ? (
            <Button size="lg" className="w-full" onClick={onStartNext}>Start on {startCourtName}</Button>
          ) : (
            <Link to={liveTo} className={buttonClasses('secondary', 'lg', 'w-full')}>Open Live</Link>
          )}
        </div>
      </TodayCard>
    );
  }

  return (
    <TodayCard id="today-now" title="Round complete" tone="success">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="type-body flex items-center gap-2">
          <CheckCircle2 size={18} className="shrink-0 text-emerald-700" aria-hidden="true" />
          No matches are waiting to be played.
        </p>
        <Link to={stageTo} className={buttonClasses('secondary', 'lg', 'w-full sm:w-auto')}>Open {stageLabel}</Link>
      </div>
    </TodayCard>
  );
}
