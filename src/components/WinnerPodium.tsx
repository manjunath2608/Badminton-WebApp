import { Crown, Medal, Sparkles, Trophy, LucideIcon } from 'lucide-react';
import { TournamentPlacement } from '../utils/tournamentPlacements';

interface WinnerPodiumProps {
  placements: TournamentPlacement[];
  title?: string;
  subtitle?: string;
  compact?: boolean;
  className?: string;
}

const placeStyles: Record<number, {
  label: string;
  iconClass: string;
  cardClass: string;
  textClass: string;
  accentClass: string;
  orderClass: string;
  stepClass: string;
  Icon: LucideIcon;
}> = {
  1: {
    label: '1st Place',
    iconClass: 'bg-amber-500 text-white shadow-amber-200/70 dark:shadow-amber-900/30',
    cardClass: 'border-amber-300/80 bg-gradient-to-br from-amber-50 via-white to-amber-100/80 dark:border-amber-700/70 dark:from-amber-950/40 dark:via-slate-900/70 dark:to-amber-900/25',
    textClass: 'text-amber-900 dark:text-amber-100',
    accentClass: 'from-amber-500 via-yellow-300 to-amber-600',
    orderClass: 'order-1 md:order-2 md:-translate-y-4',
    stepClass: 'h-11 bg-amber-400/80 dark:bg-amber-500/40',
    Icon: Crown,
  },
  2: {
    label: '2nd Place',
    iconClass: 'bg-slate-400 text-white shadow-slate-200/70 dark:shadow-slate-950/30',
    cardClass: 'border-slate-300/80 bg-gradient-to-br from-slate-50 via-white to-slate-100/80 dark:border-slate-600/70 dark:from-slate-800/70 dark:via-slate-900/70 dark:to-slate-800/40',
    textClass: 'text-slate-900 dark:text-slate-100',
    accentClass: 'from-slate-400 via-slate-200 to-slate-500',
    orderClass: 'order-2 md:order-1',
    stepClass: 'h-8 bg-slate-300/85 dark:bg-slate-500/35',
    Icon: Medal,
  },
  3: {
    label: '3rd Place',
    iconClass: 'bg-orange-500 text-white shadow-orange-200/70 dark:shadow-orange-950/30',
    cardClass: 'border-orange-300/80 bg-gradient-to-br from-orange-50 via-white to-orange-100/80 dark:border-orange-700/70 dark:from-orange-950/35 dark:via-slate-900/70 dark:to-orange-900/20',
    textClass: 'text-orange-900 dark:text-orange-100',
    accentClass: 'from-orange-500 via-orange-300 to-amber-600',
    orderClass: 'order-3',
    stepClass: 'h-6 bg-orange-300/85 dark:bg-orange-500/35',
    Icon: Medal,
  },
};

export function WinnerPodium({
  placements,
  title = 'Winners Podium',
  subtitle,
  compact = false,
  className = '',
}: WinnerPodiumProps) {
  if (placements.length === 0) return null;
  const sortedPlacements = [...placements].sort((a, b) => a.place - b.place);
  const champion = sortedPlacements.find((entry) => entry.place === 1);

  return (
    <div className={`surface-glass surface-glass-strong relative overflow-hidden rounded-lg p-3 shadow-[0_24px_64px_rgba(245,158,11,0.16)] animate-scaleIn ${compact ? 'sm:p-4' : 'sm:p-6'} ${className}`}>
      <div className="accent-bar absolute inset-x-0 top-0" />
      <div className="relative">
        {!compact && (
          <div className="mb-3 flex flex-col gap-4 sm:mb-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-amber-500 text-white shadow-lg shadow-amber-200/70 sm:h-14 sm:w-14 dark:shadow-amber-900/30">
                <Trophy size={22} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700 dark:text-amber-300">Tournament Complete</div>
                <h3 className="text-xl font-black text-slate-950 sm:text-2xl dark:text-slate-100">{title}</h3>
                {subtitle && <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{subtitle}</p>}
              </div>
            </div>
            {champion && (
              <div className="hidden rounded-lg border border-amber-200/80 bg-white/75 px-4 py-3 shadow-sm lg:block dark:border-amber-800/60 dark:bg-slate-950/35">
                <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">
                  <Sparkles size={14} />
                  Champion
                </div>
                <div className="mt-1 max-w-xs truncate text-xl font-black text-amber-950 dark:text-amber-100">{champion.teamName}</div>
              </div>
            )}
          </div>
        )}

        {compact && subtitle && (
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="truncate text-xs font-semibold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">{subtitle}</p>
            <Trophy size={16} className="shrink-0 text-amber-600 dark:text-amber-300" />
          </div>
        )}

        <div className={`grid gap-3 ${sortedPlacements.length >= 3 ? 'md:grid-cols-3 md:items-end' : sortedPlacements.length === 2 ? 'sm:grid-cols-2' : ''} animate-stagger`}>
          {sortedPlacements.map((entry) => {
            const style = placeStyles[entry.place];
            const Icon = style.Icon;
            const isChampion = entry.place === 1;
            return (
              <div key={`${entry.place}-${entry.pairId}`} className={`${style.orderClass}`}>
                <div className={`relative overflow-hidden rounded-lg border ${compact ? 'p-3' : isChampion ? 'p-3 sm:p-5' : 'p-3 sm:p-4'} ${style.cardClass}`}>
                  <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${style.accentClass}`} />
                  <div className="flex items-center gap-3">
                    <span className={`flex ${isChampion && !compact ? 'h-10 w-10 sm:h-12 sm:w-12' : 'h-10 w-10'} shrink-0 items-center justify-center rounded-lg shadow-md ${style.iconClass}`}>
                      <Icon size={isChampion && !compact ? 22 : 18} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">{style.label}</div>
                      <div className={`truncate ${isChampion && !compact ? 'text-xl sm:text-2xl' : 'text-lg'} font-black ${style.textClass}`}>{entry.teamName}</div>
                    </div>
                  </div>
                  <div className="pointer-events-none absolute bottom-2 right-3 text-5xl font-black leading-none text-slate-950/[0.045] dark:text-white/[0.05]">
                    {entry.place}
                  </div>
                </div>
                {!compact && <div className={`mx-6 hidden rounded-t-lg md:block ${style.stepClass}`} />}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
