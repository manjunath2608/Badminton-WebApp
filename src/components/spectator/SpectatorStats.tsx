import { CalendarClock, CheckCircle2, Layers, Radio, Trophy, UsersRound, type LucideIcon } from 'lucide-react';
import { cardSurface } from './SpectatorUi';
import { progressPercent } from './progress';

interface StatTileProps {
  icon: LucideIcon;
  label: string;
  value: string | number;
  hint?: string;
  tone: 'primary' | 'live' | 'done';
}

const TONE: Record<StatTileProps['tone'], string> = {
  primary: 'bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300',
  live: 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300',
  done: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300',
};

function StatTile({ icon: Icon, label, value, hint, tone }: StatTileProps) {
  return (
    <div className={`${cardSurface} flex items-center gap-2.5 p-2.5 sm:gap-3 sm:p-3`}>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:h-10 sm:w-10 ${TONE[tone]}`} aria-hidden="true">
        <Icon size={18} />
      </span>
      <div className="min-w-0">
        <div className="text-xl font-bold leading-none tabular-nums text-slate-950 sm:text-2xl dark:text-white">{value}</div>
        <div className="mt-1 truncate text-xs font-medium text-slate-600 dark:text-slate-400">{label}</div>
        {hint && <div className="truncate text-[11px] text-slate-600 dark:text-slate-400">{hint}</div>}
      </div>
    </div>
  );
}

export interface SpectatorStatsProps {
  teams: number;
  groups: number;
  live: number;
  courtsInUse: number;
  played: number;
  total: number;
  /** Before the event starts: a "Starts" tile (time, with the day as hint) in place of "Live now". */
  starts?: { time: string; day: string };
  /** After the last match: a "Finished" tile in place of "Live now", which no longer applies. */
  finished?: boolean;
}

/** Four icon tiles: teams, groups, live now (courts in use) — or the start time before the event — and matches played. */
export function SpectatorStatTiles({ teams, groups, live, courtsInUse, played, total, starts, finished = false }: SpectatorStatsProps) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3" data-testid="spectator-stats">
      <StatTile icon={UsersRound} label={teams === 1 ? 'Team' : 'Teams'} value={teams} tone="primary" />
      <StatTile icon={Layers} label={groups === 1 ? 'Group' : 'Groups'} value={groups} tone="primary" />
      {starts
        ? <StatTile icon={CalendarClock} label="Starts" value={starts.time} hint={starts.day} tone="primary" />
        : finished
        ? <StatTile icon={CheckCircle2} label="Event" value="Finished" tone="done" />
        : <StatTile icon={Radio} label="Live now" value={live} hint={live > 0 ? `${courtsInUse} ${courtsInUse === 1 ? 'court' : 'courts'} in use` : undefined} tone="live" />}
      <StatTile icon={Trophy} label="Matches played" value={`${played}/${total}`} tone="done" />
    </div>
  );
}

export interface ProgressCardProps {
  played: number;
  total: number;
  live: number;
  /** Before the event starts: no "live" count. */
  preEvent?: boolean;
  /** After the last match: "Final results" in place of the live / to-play line. */
  finished?: boolean;
  /** Next scheduled match, preformatted. */
  next?: { when: string; label: string };
}

/** Progress ring with "X of Y matches" and the next-up strip. */
export function SpectatorProgressCard({ played, total, live, next, preEvent = false, finished = false }: ProgressCardProps) {
  const pct = progressPercent(played, total);
  const r = 26;
  const circ = 2 * Math.PI * r;
  const remaining = Math.max(total - played - live, 0);
  return (
    <div className={`${cardSurface} p-3 sm:p-4`} data-testid="spectator-progress">
      <div className="flex items-center gap-4">
        <div
          className="relative h-16 w-16 shrink-0"
          role="progressbar"
          aria-label="Tournament progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${played} of ${total} matches played`}
        >
          <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90" aria-hidden="true">
            <circle cx="32" cy="32" r={r} fill="none" strokeWidth="7" className="stroke-slate-200 dark:stroke-slate-700" />
            <circle
              cx="32" cy="32" r={r} fill="none" strokeWidth="7" strokeLinecap="round"
              className="stroke-primary-600 transition-[stroke-dashoffset] duration-700 motion-reduce:transition-none"
              strokeDasharray={circ}
              strokeDashoffset={circ * (1 - pct / 100)}
            />
          </svg>
          <span className="absolute inset-0 flex items-center justify-center text-sm font-bold tabular-nums text-slate-950 dark:text-white">{pct}%</span>
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">Tournament progress</p>
          <p className="mt-0.5 text-base font-semibold tabular-nums text-slate-950 dark:text-white">{played} of {total} matches</p>
          <p className="mt-0.5 text-xs tabular-nums text-slate-600 dark:text-slate-400">
            {finished ? 'Final results are in' : preEvent ? `${remaining} to play` : `${live} live · ${remaining} to play`}
          </p>
        </div>
      </div>
      {next && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-primary-50 px-2.5 py-2 text-sm dark:bg-primary-900/20">
          <CalendarClock size={15} aria-hidden="true" className="shrink-0 text-primary-700 dark:text-primary-300" />
          <span className="shrink-0 font-semibold text-primary-900 dark:text-primary-200">Next up</span>
          <span className="min-w-0 truncate text-slate-800 dark:text-slate-200"><span className="tabular-nums">{next.when}</span>{next.when && ' · '}{next.label}</span>
        </div>
      )}
    </div>
  );
}

export interface CategorySummary {
  id: string;
  label: string;
  teams: number;
  completed: number;
  matches: number;
  progress: number;
}

/** Per-category (or single event) summary rows with a mini progress bar. */
export function SpectatorCategorySummary({ title, items }: { title: string; items: CategorySummary[] }) {
  if (items.length === 0) return null;
  return (
    <div className={`${cardSurface} p-3 sm:p-4`} data-testid="spectator-categories">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">{title}</p>
        <span className="rounded-full bg-slate-200 px-2 py-px text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">{items.length}</span>
      </div>
      <ul className="space-y-2.5">
        {items.map((item) => (
          <li key={item.id}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{item.label}</span>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-primary-800 dark:text-primary-300">{item.progress}%</span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700" aria-hidden="true">
              <div className="h-full rounded-full bg-primary-600" style={{ width: `${item.progress}%` }} />
            </div>
            <p className="mt-1 text-xs tabular-nums text-slate-600 dark:text-slate-400">{item.teams} teams · {item.completed}/{item.matches} matches</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
