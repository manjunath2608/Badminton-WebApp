import { Check, Clock3, MapPin, Star, Timer } from 'lucide-react';
import type { Match, SkillLevel, Tournament } from '../../types';
import { formatMatchSchedule } from '../../utils/formatters';
import { getMatchStageLabel } from '../../utils/matchStageLabel';
import { formatElapsed } from './formatElapsed';
import { LivePill, SkillBadge, captionChip } from './SpectatorUi';

export type SpectatorMatchMode = 'live' | 'scheduled' | 'result';

interface SpectatorMatchCardProps {
  match: Match;
  mode: SpectatorMatchMode;
  tournament: Pick<Tournament, 'settings'>;
  pairNames: Map<string, string>;
  pairSkills?: Map<string, SkillLevel | undefined>;
  courtName?: string;
  categoryLabel?: string;
  isFollowing: (pairId: string) => boolean;
  /** Teams that withdrew have nothing left to follow. */
  isWithdrawn?: (pairId: string) => boolean;
  onToggleFollow: (pairId: string) => void;
  /** Epoch ms used for the "time on court" counter of live matches. */
  now: number;
  /** Hide the clock chip (used under a time heading in the schedule timeline). */
  hideTime?: boolean;
}

/** Match card: LIVE courts get a large score board; scheduled and finished matches stay compact. */
export function SpectatorMatchCard({
  match, mode, tournament, pairNames, pairSkills, courtName, categoryLabel, isFollowing, isWithdrawn, onToggleFollow, now, hideTime = false,
}: SpectatorMatchCardProps) {
  const winner = match.score.winnerId;
  const isDraw = mode === 'result' && !winner && match.status !== 'forfeit';
  // A walkover has no real score (the stored one is a formality), so it shows who advanced and nothing else.
  const walkover = match.status === 'forfeit';
  const showScore = mode !== 'scheduled' && !walkover;
  const live = mode === 'live';
  const sets = (match.score.sets || []).filter((set) => set.isComplete || live || set.pair1Points > 0 || set.pair2Points > 0);
  const currentSetIndex = live ? sets.findIndex((set) => !set.isComplete) : -1;
  const time = hideTime ? '' : formatMatchSchedule(match.scheduledTime);
  const elapsed = live ? formatElapsed(match.startedAt, now) : '';

  const row = (pairId: string, side: 1 | 2) => {
    const name = pairNames.get(pairId) || 'TBD';
    const won = !!winner && winner === pairId;
    const following = isFollowing(pairId);
    const setsWon = side === 1 ? match.score.setsWonByPair1 : match.score.setsWonByPair2;
    return (
      <div className="flex items-center gap-1">
        {isWithdrawn?.(pairId) ? <span className="-ml-2.5 inline-block h-11 w-11 shrink-0" aria-hidden="true" /> : <button
          type="button"
          onClick={() => onToggleFollow(pairId)}
          aria-label={following ? `Unfollow ${name}` : `Follow ${name}`}
          aria-pressed={following}
          className="-ml-2.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <Star size={15} aria-hidden="true" fill={following ? 'currentColor' : 'none'} className={following ? 'text-amber-600 dark:text-amber-400' : ''} />
        </button>}
        <div className="min-w-0 flex-1">
          <span className={`block break-words ${live ? 'text-base 2xl:text-lg' : 'text-sm 2xl:text-base'} ${
            won ? 'font-bold text-slate-950 dark:text-white' : mode === 'result' && winner ? 'font-medium text-slate-600 dark:text-slate-400' : 'font-semibold text-slate-900 dark:text-slate-100'
          }`}>
            {name}
            {won && <><Check size={13} aria-hidden="true" className="ml-1 inline text-emerald-700 dark:text-emerald-400" /><span className="sr-only"> (winner)</span></>}
          </span>
          {pairSkills?.get(pairId) && (live || mode === 'scheduled') && (
            <span className="mt-0.5 inline-flex"><SkillBadge level={pairSkills.get(pairId)} /></span>
          )}
        </div>
        {showScore && (
          <div className="flex shrink-0 items-center gap-1 tabular-nums">
            {sets.map((set, i) => {
              const mine = side === 1 ? set.pair1Points : set.pair2Points;
              const theirs = side === 1 ? set.pair2Points : set.pair1Points;
              const setWon = set.isComplete && mine > theirs;
              const current = i === currentSetIndex;
              return (
                <span
                  key={i}
                  className={
                    current
                      ? 'w-11 rounded-lg bg-red-50 py-0.5 text-center text-2xl font-bold text-red-900 2xl:text-3xl dark:bg-red-900/25 dark:text-red-200'
                      : `w-7 rounded text-center text-sm ${setWon ? 'font-bold text-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`
                  }
                >
                  {mine}
                </span>
              );
            })}
            <span className={`ml-1 flex items-center justify-center rounded-lg text-center font-bold ${live ? 'h-10 w-10 text-xl' : 'h-7 w-8 text-base'} ${
              live
                ? 'bg-primary-700 text-white'
                : won
                ? 'bg-emerald-700 text-white'
                : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
            }`}>
              {setsWon}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <article
      className={`overflow-hidden rounded-xl border bg-white dark:bg-slate-900 ${
        live
          ? 'border-red-200 border-t-4 border-t-red-600 px-3 pb-2 pt-2.5 dark:border-red-900 dark:border-t-red-500'
          : 'border-slate-200 px-3 py-2 dark:border-slate-800'
      }`}
    >
      {live ? (
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1 text-sm font-bold text-slate-950 2xl:text-base dark:text-white">
            <MapPin size={14} aria-hidden="true" className="text-primary-700 dark:text-primary-300" />
            {courtName || 'Court TBA'}
          </span>
          <LivePill />
          {currentSetIndex >= 0 && <span className={`${captionChip} tabular-nums`}>Set {currentSetIndex + 1}</span>}
          {elapsed && (
            <span className="ml-auto inline-flex items-center gap-1 text-xs font-medium tabular-nums text-slate-700 dark:text-slate-300" title="Time since the match started">
              <Timer size={13} aria-hidden="true" />
              {elapsed}
            </span>
          )}
        </div>
      ) : null}
      <div className={`${live ? 'mb-0.5' : 'mb-1'} flex flex-wrap items-center gap-1.5`}>
        {mode === 'result' && (
          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/25 dark:text-emerald-300">
            {isDraw ? 'Draw' : walkover ? 'Walkover' : 'Completed'}
          </span>
        )}
        {categoryLabel && <span className="truncate text-xs font-semibold text-primary-800 dark:text-primary-300">{categoryLabel}</span>}
        <span className={captionChip}>{getMatchStageLabel(match, tournament)}</span>
        {!live && courtName && (
          <span className={`${captionChip} ${mode === 'scheduled' ? '!bg-primary-50 !font-semibold !text-primary-900 dark:!bg-primary-900/30 dark:!text-primary-200' : ''}`}>
            <MapPin size={11} aria-hidden="true" />
            {courtName}
          </span>
        )}
        {time && (
          <span className={`${captionChip} tabular-nums`}>
            <Clock3 size={11} aria-hidden="true" />
            {time}
          </span>
        )}
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {row(match.pair1Id, 1)}
        {row(match.pair2Id, 2)}
      </div>
    </article>
  );
}
