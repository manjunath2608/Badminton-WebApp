import { ChevronsRight } from 'lucide-react';
import type { BracketSlot, KnockoutBracket, Match, MatchStage } from '../../types';
import { formatMatchSchedule, formatMatchScoreLine, formatStageName } from '../../utils/formatters';
import { LivePill } from './SpectatorUi';

const STAGE_ORDER: MatchStage[] = ['round_of_64', 'round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final'];

interface SpectatorBracketProps {
  bracket: KnockoutBracket;
  /** Looks up the live match for a slot (scores, status, court, time). */
  getMatch: (id: string) => Match | undefined;
  pairNames: Map<string, string>;
  courtNames: Map<string, string>;
  /** Show the third-place match below the rounds (main bracket only when it is required). */
  showThirdPlace?: boolean;
  title?: string;
}

function BracketCard({ slot, match, pairNames, courtNames }: { slot: BracketSlot; match?: Match; pairNames: Map<string, string>; courtNames: Map<string, string> }) {
  const live = match?.status === 'in_progress';
  const walkover = match?.status === 'forfeit';
  const done = match?.status === 'completed' || walkover;
  const winnerId = match?.score?.winnerId;
  const when = formatMatchSchedule(match?.scheduledTime, match?.courtId ? courtNames.get(match.courtId) : undefined);

  const pair1 = slot.pair1Id || match?.pair1Id || undefined;
  const pair2 = slot.pair2Id || match?.pair2Id || undefined;
  // Sets are stored per match side; a slot can list its teams the other way round.
  const setsFor = (pairId: string | undefined, fallbackSide: 1 | 2) => {
    if (!match) return undefined;
    if (pairId && pairId === match.pair1Id) return match.score?.setsWonByPair1;
    if (pairId && pairId === match.pair2Id) return match.score?.setsWonByPair2;
    return fallbackSide === 1 ? match.score?.setsWonByPair1 : match.score?.setsWonByPair2;
  };
  const line = (pairId: string | undefined, setsWon: number | undefined) => {
    const name = pairId ? pairNames.get(pairId) : undefined;
    const won = !!winnerId && winnerId === pairId;
    return (
      <div className="flex items-center gap-2 px-2.5 py-1.5">
        <span className={`min-w-0 flex-1 break-words text-sm leading-snug ${
          !name ? 'italic text-slate-500 dark:text-slate-400' : won ? 'font-bold text-slate-950 dark:text-white' : done && winnerId ? 'font-medium text-slate-600 dark:text-slate-400' : 'font-semibold text-slate-900 dark:text-slate-100'
        }`}>
          {name || (match?.isBye ? 'Bye' : 'TBD')}
        </span>
        {(done || live) && !walkover && (
          <span className={`w-6 shrink-0 rounded text-center text-sm font-bold tabular-nums ${
            live ? 'bg-primary-700 text-white' : won ? 'bg-emerald-700 text-white' : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
          }`}>
            {setsWon ?? 0}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      className={`w-[200px] overflow-hidden rounded-lg border bg-white dark:bg-slate-900 ${
        live ? 'border-red-300 dark:border-red-800' : done ? 'border-slate-300 dark:border-slate-700' : 'border-dashed border-slate-300 dark:border-slate-700'
      }`}
    >
      {/* A slot can lag behind its match (winner not carried forward yet): the match knows who is playing. */}
      {line(pair1, setsFor(pair1, 1))}
      <div className="h-px bg-slate-100 dark:bg-slate-800" />
      {line(pair2, setsFor(pair2, 2))}
      {(live || when || (done && (walkover || match?.score?.sets?.length))) && (
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50 px-2.5 py-1 text-[11px] tabular-nums text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          {live ? <LivePill /> : <span className="truncate">{walkover ? 'Walkover' : done && match ? formatMatchScoreLine(match.score.sets) : when}</span>}
          {live && when && <span className="truncate">{when}</span>}
        </div>
      )}
    </div>
  );
}

/** Read-only, horizontally scrollable bracket with round headers and connector lines. */
export function SpectatorBracket({ bracket, getMatch, pairNames, courtNames, showThirdPlace = true, title }: SpectatorBracketProps) {
  const slots = Array.isArray(bracket.slots) ? bracket.slots : [];
  const stages = STAGE_ORDER.filter((stage) => slots.some((s) => s.stage === stage));
  const columns = stages.map((stage) => slots.filter((s) => s.stage === stage).sort((a, b) => a.position - b.position));
  const thirdPlace = showThirdPlace ? slots.find((s) => s.stage === 'third_place') : undefined;
  if (columns.length === 0) return null;
  const aligned = columns.map((col, i) => i < columns.length - 1 && col.length === columns[i + 1].length * 2);
  const connectsFromPrev = (i: number) => i > 0 && aligned[i - 1];
  const line = 'pointer-events-none absolute bg-slate-300 dark:bg-slate-600';

  return (
    <div data-testid="spectator-bracket" aria-label={title ? `${title} bracket` : 'Bracket'}>
      {columns.length > 1 && (
        <p className="mb-1.5 flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
          <ChevronsRight size={13} aria-hidden="true" />
          Scroll sideways to follow the rounds
        </p>
      )}
      <div className="sp-scroll-x rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900" tabIndex={0} role="region" aria-label={`${title || 'Bracket'} rounds, scrollable`}>
        <div className="flex w-max items-stretch">
          {columns.map((col, ci) => (
            <div key={stages[ci]} className="flex flex-col">
              <div className="mb-2 px-3">
                <div className="rounded-md bg-slate-100 py-1 text-center text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {formatStageName(stages[ci])}
                </div>
              </div>
              <div className="flex flex-1 flex-col">
                {col.map((slot, si) => {
                  const match = slot.matchId ? getMatch(slot.matchId) : undefined;
                  return (
                    <div key={slot.id} className="relative flex flex-1 items-center px-3 py-1.5" style={{ minHeight: 104 }}>
                      {connectsFromPrev(ci) && <span className={`${line} left-0 top-1/2 h-px w-3`} aria-hidden="true" />}
                      <BracketCard slot={slot} match={match} pairNames={pairNames} courtNames={courtNames} />
                      {ci < columns.length - 1 && aligned[ci] && (
                        <>
                          <span className={`${line} right-0 top-1/2 h-px w-3`} aria-hidden="true" />
                          <span
                            className={`${line} right-0 w-px ${si % 2 === 0 ? 'top-1/2 bottom-0' : 'top-0 bottom-1/2'}`}
                            aria-hidden="true"
                          />
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {thirdPlace && (
          <div className="mt-3 border-t border-slate-200 pt-3 dark:border-slate-800">
            <div className="mb-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">{formatStageName('third_place')}</div>
            <BracketCard
              slot={thirdPlace}
              match={thirdPlace.matchId ? getMatch(thirdPlace.matchId) : undefined}
              pairNames={pairNames}
              courtNames={courtNames}
            />
          </div>
        )}
      </div>
    </div>
  );
}
