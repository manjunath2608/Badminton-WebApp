import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../common/Card';

export interface NextUpRow {
  id: string;
  team1: string;
  team2: string;
  /** Stage label ("Group A", "Semifinal"). */
  stage: string;
  /** "10:00 · Court 2" */
  when?: string;
  to: string;
}

export interface RecentRow {
  id: string;
  team1: string;
  team2: string;
  winner: 1 | 2 | null;
  scoreLine: string;
  to: string;
}

function ListCard({ id, title, viewAllTo, viewAllLabel = 'View all', empty, hasRows, children }: {
  id: string; title: string; viewAllTo: string; viewAllLabel?: string; empty: string; hasRows: boolean; children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <Card padding={false} className="overflow-hidden">
        <div className="flex min-h-12 items-center justify-between gap-3 px-4">
          <h3 id={id} className="type-section-title">{title}</h3>
          <Link to={viewAllTo} className="type-caption inline-flex min-h-11 items-center px-1 font-semibold text-primary-700 underline-offset-2 hover:underline">
            {viewAllLabel}
          </Link>
        </div>
        {hasRows ? (
          <ul className="divide-y divide-slate-100 border-t border-slate-100">{children}</ul>
        ) : (
          <p className="type-body border-t border-slate-100 px-4 py-4 text-slate-500">{empty}</p>
        )}
      </Card>
    </section>
  );
}

const ROW = 'flex min-h-14 px-4 py-2 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500';

/** Next scheduled matches (3 rows). Plain list with a "View all" link; each row opens the stage page. */
export function NextUpList({ rows, viewAllTo }: { rows: NextUpRow[]; viewAllTo: string }) {
  return (
    <ListCard id="today-next-title" title="Next up" viewAllTo={viewAllTo} empty="No upcoming matches." hasRows={rows.length > 0}>
      {rows.map((row) => (
        <li key={row.id}>
          <Link to={row.to} className={`${ROW} flex-col justify-center gap-0.5`}>
            <span className="type-body line-clamp-2 break-words font-semibold text-slate-900">
              {row.team1} <span className="font-normal text-slate-500">vs</span> {row.team2}
            </span>
            <span className="type-caption truncate">{[row.stage, row.when].filter(Boolean).join(' · ')}</span>
          </Link>
        </li>
      ))}
    </ListCard>
  );
}

/** Latest finished matches (3 rows); the winner is emphasised. */
export function RecentResultsList({ rows, viewAllTo, title = 'Recent results' }: { rows: RecentRow[]; viewAllTo: string; title?: string }) {
  return (
    <ListCard id="today-recent-title" title={title} viewAllTo={viewAllTo} empty="No results yet." hasRows={rows.length > 0}>
      {rows.map((row) => (
        <li key={row.id}>
          <Link to={row.to} className={`${ROW} items-center justify-between gap-3`}>
            <span className="type-body line-clamp-2 min-w-0 break-words">
              <span className={row.winner === 1 ? 'font-semibold text-emerald-800' : 'text-slate-700'}>{row.team1}</span>
              <span className="mx-1.5 text-slate-500">vs</span>
              <span className={row.winner === 2 ? 'font-semibold text-emerald-800' : 'text-slate-700'}>{row.team2}</span>
            </span>
            <span className="type-caption shrink-0 font-mono text-slate-600">{row.scoreLine}</span>
          </Link>
        </li>
      ))}
    </ListCard>
  );
}
