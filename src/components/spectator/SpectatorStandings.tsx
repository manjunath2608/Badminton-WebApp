import type { GroupStanding } from '../../types';

type StandingRow = GroupStanding & { tieUnresolved?: boolean; tiedWithRank?: number };

export interface SpectatorStandingsProps {
  groupName: string;
  categoryLabel?: string;
  /** Completed/total matches of the group. */
  progress: string;
  rows: GroupStanding[];
  showDraws: boolean;
  /** Label of the lower-tier (Plate) bracket a team is headed to, keyed by pair id. */
  plateLabelByPairId: Map<string, string>;
  /** Legend text for the lower-tier rail, e.g. "3rdPlace-Bracket". */
  plateLegend?: string;
  /** Teams that withdrew: listed below the real teams, tagged, never qualified. */
  withdrawnPairIds?: Set<string>;
}

const th = 'px-1.5 py-1.5 text-center text-xs font-semibold text-slate-600 dark:text-slate-400';
const signed = (n: number | undefined) => `${(n ?? 0) > 0 ? '+' : ''}${n ?? 0}`;
const td = 'px-1.5 py-2 text-center text-sm tabular-nums';

/** Compact group table: rank + team (sticky on narrow screens), P W L +/- Pts, qualified-zone rail. */
export function SpectatorStandings({ groupName, categoryLabel, progress, rows, showDraws, plateLabelByPairId, plateLegend = 'Plate bracket', withdrawnPairIds }: SpectatorStandingsProps) {
  const hasZones = rows.some((r) => r.qualified || plateLabelByPairId.has(r.pairId));
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" aria-label={`Group ${groupName} standings`}>
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950">
        <div className="min-w-0">
          {categoryLabel && <p className="truncate text-xs font-semibold text-primary-800 dark:text-primary-300">{categoryLabel}</p>}
          <h3 className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">Group {groupName}</h3>
        </div>
        <span className="rounded-full bg-slate-200 px-2 py-px text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300" title="Matches played in this group">{progress} played</span>
      </div>
      <div className="sp-scroll-x">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-10 bg-white py-1.5 pl-3 pr-1.5 text-left text-xs font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-400">Team</th>
              <th scope="col" className={th} title="Played">P</th>
              <th scope="col" className={th} title="Won">W</th>
              {showDraws && <th scope="col" className={th} title="Drawn">D</th>}
              <th scope="col" className={th} title="Lost">L</th>
              <th scope="col" className={th} title="Set difference">Sets</th>
              <th scope="col" className={th} title="Point difference">PD</th>
              <th scope="col" className={`${th} pr-3`} title="Total points scored">PF</th>
            </tr>
          </thead>
          <tbody>
            {(rows as StandingRow[]).map((s) => {
              const withdrawn = !!withdrawnPairIds?.has(s.pairId);
              const plate = !s.qualified && !withdrawn ? plateLabelByPairId.get(s.pairId) : undefined;
              const rail = s.qualified ? 'border-l-emerald-600' : plate ? 'border-l-primary-500' : 'border-l-transparent';
              const bg = s.qualified ? 'bg-emerald-50 dark:bg-emerald-950' : 'bg-white dark:bg-slate-900';
              return (
                <tr key={s.pairId} className={s.qualified ? 'bg-emerald-50/70 dark:bg-emerald-900/15' : ''}>
                  <th
                    scope="row"
                    className={`sticky left-0 z-10 min-w-[9rem] max-w-[12rem] border-b border-l-4 border-slate-100 py-2 pl-2 pr-1.5 text-left font-normal dark:border-slate-800 ${rail} ${bg}`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-4 shrink-0 text-center text-xs font-bold tabular-nums text-slate-600 dark:text-slate-400">{withdrawn ? '–' : s.rank}</span>
                      <div className="min-w-0">
                        <div className={`break-words text-sm font-semibold leading-snug ${withdrawn ? 'text-slate-600 dark:text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>{s.teamName}</div>
                        {(s.qualified || plate || s.tieUnresolved || withdrawn) && (

                          <div className="mt-0.5 flex flex-wrap gap-1">
                            {withdrawn && <span className="text-[11px] font-semibold text-red-800 dark:text-red-300">Withdrawn</span>}
                            {s.qualified && <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">Qualified</span>}
                            {plate && <span className="text-[11px] font-semibold text-primary-800 dark:text-primary-300">{plate}</span>}
                            {s.tieUnresolved && (
                              <span className="rounded bg-amber-100 px-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/30 dark:text-amber-200" title="Still level after every tiebreak">
                                Tied{s.tiedWithRank ? ` for ${s.tiedWithRank}` : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </th>
                  <td className={`${td} border-b border-slate-100 text-slate-700 dark:border-slate-800 dark:text-slate-300`}>{s.played}</td>
                  <td className={`${td} border-b border-slate-100 font-semibold text-emerald-800 dark:border-slate-800 dark:text-emerald-300`}>{s.wins}</td>
                  {showDraws && <td className={`${td} border-b border-slate-100 text-amber-800 dark:border-slate-800 dark:text-amber-300`}>{s.draws || 0}</td>}
                  <td className={`${td} border-b border-slate-100 text-red-700 dark:border-slate-800 dark:text-red-300`}>{s.losses}</td>
                  <td className={`${td} border-b border-slate-100 text-slate-700 dark:border-slate-800 dark:text-slate-300`}>{signed(s.setDifference)}</td>
                  <td className={`${td} border-b border-slate-100 text-slate-700 dark:border-slate-800 dark:text-slate-300`}>{signed(s.pointDifference)}</td>
                  <td className={`${td} border-b border-slate-100 pr-3 font-bold text-slate-900 dark:border-slate-800 dark:text-slate-100`}>{s.pointsFor}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-slate-200 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:text-slate-400">
        {hasZones && (
          <>
            <span className="inline-flex items-center gap-1"><span className="h-3 w-1 rounded-sm bg-emerald-600" aria-hidden="true" />Main bracket</span>
            {plateLabelByPairId.size > 0 && <span className="inline-flex items-center gap-1"><span className="h-3 w-1 rounded-sm bg-primary-500" aria-hidden="true" />{plateLegend}</span>}
          </>
        )}
        <span className="tabular-nums">Sets = set diff. · PD = point diff. · PF = points scored</span>
      </div>
    </section>
  );
}
