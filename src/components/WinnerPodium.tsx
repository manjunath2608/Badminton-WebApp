import { Crown, Medal, Trophy, LucideIcon } from 'lucide-react';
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
  Icon: LucideIcon;
}> = {
  1: {
    label: '1st Place',
    iconClass: 'bg-amber-500 text-white shadow-amber-200/70',
    cardClass: 'border-amber-300/80 bg-amber-50/80 dark:border-amber-700/70 dark:bg-amber-900/20',
    textClass: 'text-amber-900 dark:text-amber-100',
    Icon: Crown,
  },
  2: {
    label: '2nd Place',
    iconClass: 'bg-slate-400 text-white shadow-slate-200/70',
    cardClass: 'border-slate-300/80 bg-slate-50/80 dark:border-slate-600/70 dark:bg-slate-900/20',
    textClass: 'text-slate-900 dark:text-slate-100',
    Icon: Medal,
  },
  3: {
    label: '3rd Place',
    iconClass: 'bg-orange-500 text-white shadow-orange-200/70',
    cardClass: 'border-orange-300/80 bg-orange-50/80 dark:border-orange-700/70 dark:bg-orange-900/20',
    textClass: 'text-orange-900 dark:text-orange-100',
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

  return (
    <div className={`relative overflow-hidden rounded-2xl border border-amber-200/80 bg-gradient-to-br from-white/92 via-amber-50/80 to-blue-50/70 p-4 shadow-[0_18px_48px_rgba(245,158,11,0.13)] dark:border-amber-700/50 dark:from-slate-900/80 dark:via-amber-950/30 dark:to-slate-900/70 animate-scaleIn ${className}`}>
      <div className="relative">
        {!compact && (
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500 text-white shadow-lg shadow-amber-200/70 dark:shadow-amber-900/30">
              <Trophy size={24} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-700 dark:text-amber-300">Tournament Complete</div>
              <h3 className="text-2xl font-black text-slate-950 dark:text-slate-100">{title}</h3>
              {subtitle && <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{subtitle}</p>}
            </div>
          </div>
        )}

        {compact && subtitle && (
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">{subtitle}</p>
        )}

        <div className={`grid gap-3 ${placements.length >= 3 ? 'sm:grid-cols-3' : placements.length === 2 ? 'sm:grid-cols-2' : ''} animate-stagger`}>
          {placements.map((entry) => {
            const style = placeStyles[entry.place];
            const Icon = style.Icon;
            return (
              <div key={`${entry.place}-${entry.pairId}`} className={`rounded-xl border p-3 ${style.cardClass}`}>
                <div className="flex items-center gap-2">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-md ${style.iconClass}`}>
                    <Icon size={17} />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">{style.label}</div>
                    <div className={`truncate text-lg font-extrabold ${style.textClass}`}>{entry.teamName}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
