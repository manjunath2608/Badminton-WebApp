import { Hourglass, MapPin, Star } from 'lucide-react';
import type { Match, Tournament } from '../../types';
import type { CourtBoard, CourtQueue, TeamWhereabouts } from '../../utils/courtQueue';
import { getMatchStageLabel } from '../../utils/matchStageLabel';
import { LivePill, cardSurface, captionChip } from './SpectatorUi';

export interface CourtBoardSection {
  tournament: Tournament;
  /** Category name when the event has more than one. */
  label?: string;
  board: CourtBoard;
  groupNameById: Map<string, string>;
  /** Results are final: this category has no play left, so it shows no courts. */
  finished?: boolean;
  /** Matches are still to come (possibly waiting for their teams): idle courts then read "Free". */
  moreToCome?: boolean;
}

interface Shared {
  pairNames: Map<string, string>;
  isFollowing: (pairId: string) => boolean;
}

const ORDINAL = ['Next', '2nd', '3rd', '4th', '5th', '6th'];
/** Rows shown per court before "+N more". */
const QUEUE_PREVIEW = 3;

function Teams({ match, pairNames, isFollowing }: { match: Match } & Shared) {
  const name = (pairId: string) => (
    <span className={`min-w-0 break-words ${isFollowing(pairId) ? 'font-bold text-amber-900 dark:text-amber-200' : ''}`}>
      {isFollowing(pairId) && <Star size={12} aria-label="Followed" fill="currentColor" className="mr-0.5 inline text-amber-600" />}
      {pairNames.get(pairId) || 'TBD'}
    </span>
  );
  return (
    <span className="flex min-w-0 flex-col text-sm leading-snug text-slate-900 dark:text-slate-100">
      {name(match.pair1Id)}
      <span className="text-[11px] font-medium uppercase text-slate-500">vs</span>
      {name(match.pair2Id)}
    </span>
  );
}

function liveScore(match: Match) {
  const sets = (match.score.sets || []).filter((set) => set.pair1Points > 0 || set.pair2Points > 0);
  return sets.map((set) => `${set.pair1Points}-${set.pair2Points}`).join('  ');
}

function CourtCard({ entry, section, preEvent, shared }: { entry: CourtQueue; section: CourtBoardSection; preEvent: boolean; shared: Shared }) {
  const everything = [...(entry.now ? [entry.now] : []), ...entry.queue];
  const groupNames = [...new Set(everything.map((m) => (m.groupId ? section.groupNameById.get(m.groupId) : undefined)).filter(Boolean))];
  const what = groupNames.length > 0 ? `Group ${groupNames.join(', ')}` : everything.length > 0 ? 'Knockout' : '';
  const rest = entry.queue.slice(0, QUEUE_PREVIEW);
  const more = entry.queue.length - rest.length;
  return (
    <article className={`${cardSurface} overflow-hidden`} data-testid="court-card">
      <header className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/60">
        <MapPin size={15} aria-hidden="true" className="shrink-0 text-primary-700 dark:text-primary-300" />
        <h3 className="text-sm font-bold text-slate-950 dark:text-white">{entry.court.name}</h3>
        {what && <span className="truncate text-xs font-medium text-slate-600 dark:text-slate-400">{what}</span>}
        {section.label && <span className="ml-auto shrink-0 text-xs font-semibold text-primary-800 dark:text-primary-300">{section.label}</span>}
      </header>
      <ol className="divide-y divide-slate-100 dark:divide-slate-800">
        {entry.now && (
          <li className="flex items-start gap-3 bg-red-50/60 px-3 py-2 dark:bg-red-950/20">
            <span className="w-12 shrink-0 pt-0.5"><LivePill label="NOW" /></span>
            <Teams match={entry.now} {...shared} />
            <span className="ml-auto shrink-0 pt-0.5 text-sm font-bold tabular-nums text-red-900 dark:text-red-200">{liveScore(entry.now)}</span>
          </li>
        )}
        {rest.map((match, index) => (
          <li key={match.id} className="flex items-start gap-3 px-3 py-2">
            <span className={`w-12 shrink-0 pt-0.5 text-xs font-bold ${index === 0 ? 'text-primary-800 dark:text-primary-300' : 'text-slate-500'}`}>
              {index === 0 && !entry.now && preEvent ? 'First' : ORDINAL[index] ?? `${index + 1}th`}
            </span>
            <Teams match={match} {...shared} />
            {match.stage !== 'group' && <span className={`${captionChip} ml-auto shrink-0`}>{getMatchStageLabel(match, section.tournament)}</span>}
          </li>
        ))}
        {everything.length === 0 && (
          <li className="px-3 py-2 text-sm text-slate-600 dark:text-slate-400">Free: the next knockout match goes here.</li>
        )}
        {more > 0 && <li className="px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">+{more} more on this court</li>}
      </ol>
    </article>
  );
}

/** One card per court: the match on now and the queue after it. No times: courts play back to back. */
export function SpectatorCourtBoard({ sections, preEvent, startsLabel, ...shared }: Shared & {
  sections: CourtBoardSection[];
  preEvent: boolean;
  /** e.g. "10:00", shown before the event. */
  startsLabel?: string;
}) {
  const waiting = sections.filter((section) => !section.finished).flatMap((section) => section.board.waiting.map((match) => ({ match, section })));
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700 dark:text-slate-300">
        {preEvent && startsLabel ? `Play starts at ${startsLabel}. ` : ''}
        No fixed times: each court plays its matches one after another. Tap <Star size={13} aria-hidden="true" className="inline -mt-0.5" /> on a team to follow it.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
        {sections.filter((section) => !section.finished).flatMap((section) => section.board.courts
          .filter((entry) => entry.now || entry.queue.length > 0 || section.board.waiting.length > 0 || section.moreToCome)
          .map((entry) => <CourtCard key={entry.court.id} entry={entry} section={section} preEvent={preEvent} shared={shared} />))}
      </div>
      {waiting.length > 0 && (
        <section className={`${cardSurface} p-3`} aria-label="Waiting for a free court">
          <h3 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-950 dark:text-white">
            <Hourglass size={14} aria-hidden="true" /> Waiting for a free court
          </h3>
          <ol className="space-y-2">
            {waiting.map(({ match, section }) => (
              <li key={match.id} className="flex items-start gap-3">
                <span className={`${captionChip} shrink-0`}>{getMatchStageLabel(match, section.tournament)}</span>
                <Teams match={match} {...shared} />
                {section.label && <span className="ml-auto shrink-0 text-xs font-semibold text-primary-800 dark:text-primary-300">{section.label}</span>}
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

/** "Your teams": where each followed team plays next. */
export function SpectatorYourTeams({ teams }: {
  teams: Array<{ pairId: string; name: string; category?: string; where: TeamWhereabouts; note?: string }>;
}) {
  const describe = (where: TeamWhereabouts, note?: string) => {
    switch (where.kind) {
      case 'playing': return { strong: `Playing now on ${where.court.name}`, live: true };
      case 'queued': return {
        strong: where.ahead === 0 ? `Next on ${where.court.name}` : `${where.court.name}: ${where.ahead} ${where.ahead === 1 ? 'match' : 'matches'} before theirs`,
        live: false,
      };
      case 'waiting': return { strong: 'Next match: waiting for a free court', live: false };
      default: return { strong: note || 'No match lined up right now', live: false };
    }
  };
  return (
    <section className={`${cardSurface} p-3`} aria-label="Your teams" data-testid="your-teams">
      <h2 className="mb-2 flex items-center gap-1.5 text-sm font-bold text-slate-950 dark:text-white">
        <Star size={14} aria-hidden="true" fill="currentColor" className="text-amber-600" /> Your teams
      </h2>
      <ul className="space-y-2">
        {teams.map((team) => {
          const d = describe(team.where, team.note);
          return (
            <li key={team.pairId} className="flex items-start justify-between gap-3">
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-slate-950 dark:text-white">{team.name}</span>
                {team.category && <span className="block text-xs text-slate-600 dark:text-slate-400">{team.category}</span>}
              </span>
              <span className={`shrink-0 text-right text-sm font-semibold ${d.live ? 'text-red-800 dark:text-red-300' : 'text-primary-800 dark:text-primary-300'}`}>
                {d.live && <span className="mr-1 inline-block align-middle"><LivePill label="LIVE" /></span>}
                {d.strong}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
