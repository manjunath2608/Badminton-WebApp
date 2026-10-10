import { Crown, Medal } from 'lucide-react';
import type { TournamentPlacement } from '../../utils/tournamentPlacements';

const PLACE = {
  1: { label: '1st', Icon: Crown, tone: 'bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200' },
  2: { label: '2nd', Icon: Medal, tone: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200' },
  3: { label: '3rd', Icon: Medal, tone: 'bg-orange-100 text-orange-900 dark:bg-orange-900/30 dark:text-orange-200' },
} as const;

/** Tight podium: a flat card with one row per placing. */
export function SpectatorPodium({ title, subtitle, placements }: { title: string; subtitle?: string; placements: TournamentPlacement[] }) {
  if (placements.length === 0) return null;
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900" aria-label={title}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">{title}</h2>
        {subtitle && <span className="truncate text-xs text-slate-600 dark:text-slate-400">{subtitle}</span>}
      </div>
      <ol className="grid gap-1.5 sm:grid-cols-3">
        {[...placements].sort((a, b) => a.place - b.place).map((p) => {
          const meta = PLACE[p.place];
          const Icon = meta.Icon;
          return (
            <li key={`${p.place}-${p.pairId}`} className="flex items-center gap-2 rounded-md bg-slate-50 px-2 py-1.5 dark:bg-slate-950">
              <span className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-bold ${meta.tone}`}>
                <Icon size={12} aria-hidden="true" />
                {meta.label}
              </span>
              <span className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{p.teamName}</span>
              {p.tieUnresolved && <span className="shrink-0 rounded bg-amber-100 px-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">Tied</span>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
