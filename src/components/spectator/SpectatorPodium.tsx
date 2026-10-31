import { Crown, Medal, Trophy } from 'lucide-react';
import type { TournamentPlacement } from '../../utils/tournamentPlacements';

const PLACE = {
  1: { label: '1st place', Icon: Crown, card: 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-900/20', chip: 'bg-amber-600 text-white', step: 'h-12 bg-amber-200 text-amber-950 dark:bg-amber-800/60 dark:text-amber-100', order: 'sm:order-2' },
  2: { label: '2nd place', Icon: Medal, card: 'border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800/60', chip: 'bg-slate-600 text-white', step: 'h-8 bg-slate-200 text-slate-900 dark:bg-slate-700 dark:text-slate-100', order: 'sm:order-1' },
  3: { label: '3rd place', Icon: Medal, card: 'border-orange-300 bg-orange-50 dark:border-orange-800 dark:bg-orange-900/20', chip: 'bg-orange-700 text-white', step: 'h-6 bg-orange-200 text-orange-950 dark:bg-orange-800/50 dark:text-orange-100', order: 'sm:order-3' },
} as const;

/** Flat podium: champion callout plus 1st/2nd/3rd blocks (2-1-3 on wider screens). */
export function SpectatorPodium({ title, subtitle, placements, id, championLabel = 'champions', pendingThird }: {
  title: string;
  subtitle?: string;
  placements: TournamentPlacement[];
  id?: string;
  /** Who the top team is, e.g. "champions" or "Silver winners". */
  championLabel?: string;
  /** Shown under the podium while 3rd place is still to be decided elsewhere (the Plate final). */
  pendingThird?: string;
}) {
  if (placements.length === 0) return null;
  const sorted = [...placements].sort((a, b) => a.place - b.place);
  const champion = sorted.find((p) => p.place === 1);
  return (
    <section id={id} className="scroll-mt-20 rounded-xl border border-slate-200 bg-white p-3 sm:p-4 dark:border-slate-800 dark:bg-slate-900" aria-label={title}>
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300" aria-hidden="true">
          <Trophy size={15} />
        </span>
        <h2 className="min-w-0 truncate text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-100">{title}</h2>
        {subtitle && <span className="ml-auto shrink-0 truncate text-xs text-slate-600 dark:text-slate-400">{subtitle}</span>}
      </div>
      {champion && (
        <p className="mb-3 text-sm text-slate-700 dark:text-slate-300">
          Congratulations to the {championLabel}, <span className="font-bold text-slate-950 dark:text-white">{champion.teamName}</span>!
        </p>
      )}
      <ol className="grid gap-2 sm:grid-cols-3 sm:items-end">
        {sorted.map((p) => {
          const meta = PLACE[p.place];
          const Icon = meta.Icon;
          const first = p.place === 1;
          return (
            <li key={`${p.place}-${p.pairId}`} className={meta.order}>
              <div className={`flex items-center gap-3 rounded-xl border px-3 ${first ? 'py-4 sm:flex-col sm:py-5 sm:text-center' : 'py-3 sm:flex-col sm:text-center'} ${meta.card}`}>
                <span className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-bold ${meta.chip}`}>
                  <Icon size={14} aria-hidden="true" />
                  {meta.label}
                </span>
                <span className={`min-w-0 flex-1 break-words font-bold text-slate-950 sm:w-full sm:flex-none dark:text-white ${first ? 'text-lg sm:text-xl' : 'text-base'} leading-snug`}>{p.teamName}</span>
                {p.tieUnresolved && <span className="shrink-0 rounded bg-amber-100 px-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/30 dark:text-amber-200">Tied</span>}
              </div>
              <div className={`mx-4 hidden items-center justify-center rounded-b-lg text-lg font-bold tabular-nums sm:flex ${meta.step}`} aria-hidden="true">{p.place}</div>
            </li>
          );
        })}
      </ol>
      {pendingThird && <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">{pendingThird}</p>}
    </section>
  );
}
