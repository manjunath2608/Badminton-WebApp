import { Star } from 'lucide-react';
import type { Group, Pair, SkillLevel, Tournament } from '../../types';
import { SkillBadge, cardSurface } from './SpectatorUi';

export interface SpectatorTeamsProps {
  sections: { tournament: Tournament; pairs: Pair[] }[];
  multiCategory: boolean;
  categoryLabel: (tournament: Tournament) => string;
  pairSkills: Map<string, SkillLevel | undefined>;
  groupFor: (pair: Pair) => Group | undefined;
  isFollowing: (pairId: string) => boolean;
  onToggleFollow: (pairId: string) => void;
  pairName: (pairId: string) => string;
  /** Teams that withdrew: shown with a badge, nothing left to follow. */
  withdrawnPairIds?: Set<string>;
}

/** Registered teams per category with seed, skill, group, check-in and follow. */
export function SpectatorTeams({ sections, multiCategory, categoryLabel, pairSkills, groupFor, isFollowing, onToggleFollow, pairName, withdrawnPairIds }: SpectatorTeamsProps) {
  return (
    <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-1">
      {sections.map(({ tournament, pairs }) => (
        <div key={tournament.id} className={`${cardSurface} overflow-hidden`}>
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
            <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
              {multiCategory ? categoryLabel(tournament) : 'All teams'}
            </h3>
            <span className="rounded-full bg-slate-200 px-2 py-px text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">{pairs.length}</span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {pairs.length === 0 ? (
              <div className="px-3 py-4 text-center text-sm text-slate-600 dark:text-slate-400">No teams in this category yet</div>
            ) : pairs.map((pair) => {
              const group = groupFor(pair);
              const following = isFollowing(pair.id);
              const withdrawn = !!withdrawnPairIds?.has(pair.id);
              return (
                <div key={pair.id} className="flex items-center gap-3 px-3 py-2">
                  {pair.seeding !== undefined && (
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-xs font-bold tabular-nums text-primary-800 dark:bg-primary-900/30 dark:text-primary-200" title={`Seed ${pair.seeding}`}>
                      <span className="sr-only">Seed </span>{pair.seeding}
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <span className={`block break-words text-sm font-semibold ${withdrawn ? 'text-slate-600 line-through dark:text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>{pair.teamName}</span>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {withdrawn && <span className="rounded-full bg-red-50 px-2 py-px text-[11px] font-semibold text-red-800 dark:bg-red-900/25 dark:text-red-300">Withdrawn</span>}
                      <SkillBadge level={pairSkills.get(pair.id)} />
                      {group && <span className="rounded-full bg-slate-100 px-2 py-px text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">Group {group.name}</span>}
                      {pair.checkedIn && !withdrawn && <span className="rounded-full bg-emerald-50 px-2 py-px text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/25 dark:text-emerald-300">Checked in</span>}
                    </div>
                  </div>
                  {!withdrawn && <button
                    type="button"
                    onClick={() => onToggleFollow(pair.id)}
                    aria-pressed={following}
                    aria-label={following ? `Unfollow ${pairName(pair.id)}` : `Follow ${pairName(pair.id)}`}
                    className={`inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      following
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-900/25 dark:text-amber-200'
                        : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    <Star size={13} aria-hidden="true" fill={following ? 'currentColor' : 'none'} />
                    {following ? 'Following' : 'Follow'}
                  </button>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
