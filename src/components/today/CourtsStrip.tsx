import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Badge } from '../common/Badge';
import { Card } from '../common/Card';

export interface TodayCourt {
  id: string;
  name: string;
  state: 'free' | 'in_use' | 'maintenance';
  /** One line: "Alpha vs Bravo" for a court in use. */
  matchLine?: string;
}

const STATE_BADGE: Record<TodayCourt['state'], { variant: string; label: string }> = {
  free: { variant: 'default', label: 'Free' },
  in_use: { variant: 'success', label: 'In use' },
  maintenance: { variant: 'warning', label: 'Maintenance' },
};

/**
 * Read-only courts overview: one compact row per court. Court control lives on Live, so the whole row is a
 * 56px link there.
 */
export function CourtsStrip({ courts, to }: { courts: TodayCourt[]; to: string }) {
  const inUse = courts.filter((court) => court.state === 'in_use').length;
  return (
    <section aria-labelledby="today-courts-title">
      <Card padding={false} className="overflow-hidden">
        <div className="flex min-h-11 items-center justify-between gap-3 px-4">
          <h3 id="today-courts-title" className="type-section-title">Courts</h3>
          <span className="type-caption">{inUse} of {courts.length} in use</span>
        </div>
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {courts.map((court) => {
            const badge = STATE_BADGE[court.state];
            return (
              <li key={court.id}>
                <Link to={to} className="flex min-h-14 items-center gap-3 px-4 py-2 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500">
                  <span className="min-w-0 flex-1">
                    <span className="type-body block font-semibold text-slate-900">{court.name}</span>
                    <span className="type-caption block truncate">{court.matchLine ?? 'No active match'}</span>
                  </span>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                  <ChevronRight size={18} className="shrink-0 text-slate-400" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>
    </section>
  );
}
