import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Match } from '../../types';
import { formatMatchSchedule } from '../../utils/formatters';

/** Matches are shown in full once a viewer asks; until then the timeline stops after roughly this many. */
export const SCHEDULE_PREVIEW_COUNT = 6;

interface SpectatorScheduleProps {
  matches: Match[];
  /** Renders one match (rendered without its own clock chip, the time heading carries it). */
  renderMatch: (match: Match) => ReactNode;
}

/** Upcoming matches as a timeline grouped by start time, with court chips on each card. */
export function SpectatorSchedule({ matches, renderMatch }: SpectatorScheduleProps) {
  const [showAll, setShowAll] = useState(false);
  const slots: { time: string; matches: Match[] }[] = [];
  matches.forEach((match) => {
    const time = formatMatchSchedule(match.scheduledTime) || 'Time to be announced';
    const last = slots[slots.length - 1];
    if (last && last.time === time) last.matches.push(match);
    else slots.push({ time, matches: [match] });
  });

  let shown = 0;
  const visible = showAll ? slots : slots.filter((slot) => {
    if (shown >= SCHEDULE_PREVIEW_COUNT) return false;
    shown += slot.matches.length;
    return true;
  });
  const visibleCount = visible.reduce((sum, slot) => sum + slot.matches.length, 0);
  const hidden = matches.length - visibleCount;

  return (
    <div>
      <ol className="relative space-y-4">
        {visible.map((slot, index) => (
          <li key={`${slot.time}-${index}`} className="group relative pl-6">
            <span className="absolute left-[7px] top-6 bottom-[-1rem] w-px bg-slate-300 group-last:hidden dark:bg-slate-700" aria-hidden="true" />
            <span className={`absolute left-0 top-1 h-[15px] w-[15px] rounded-full border-2 ${index === 0 ? 'border-primary-600 bg-primary-600' : 'border-primary-600 bg-white dark:bg-slate-950'}`} aria-hidden="true" />
            <div className="mb-1.5 flex items-baseline gap-2">
              <h3 className="text-sm font-bold tabular-nums text-slate-900 2xl:text-base dark:text-slate-100">{slot.time}</h3>
              <span className="text-xs text-slate-600 dark:text-slate-400">{slot.matches.length} {slot.matches.length === 1 ? 'match' : 'matches'}</span>
              {index === 0 && <span className="rounded-full bg-primary-700 px-2 py-px text-[11px] font-semibold text-white">Up next</span>}
            </div>
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 2xl:grid-cols-1">
              {slot.matches.map((match) => renderMatch(match))}
            </div>
          </li>
        ))}
      </ol>
      {(hidden > 0 || showAll) && matches.length > SCHEDULE_PREVIEW_COUNT && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-3 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {showAll ? <>Show fewer <ChevronUp size={15} aria-hidden="true" /></> : <>Show all {matches.length} matches <ChevronDown size={15} aria-hidden="true" /></>}
        </button>
      )}
    </div>
  );
}
