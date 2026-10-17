import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, ChevronRight, Wrench } from 'lucide-react';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { TodayCard } from './TodayCard';

export interface AttentionItem {
  id: string;
  severity: 'critical' | 'warning';
  title: string;
  detail?: string;
  /** Fix link. Items without one are shown as plain rows. */
  to?: string;
  repairable?: boolean;
}

export interface NeedsAttentionProps {
  items: AttentionItem[];
  /** "Repair safe issues" (court managers only): the page passes it only when there is something to repair. */
  onRepair?: () => void;
  /** Title when there is something to show. Default "Needs attention". */
  title?: string;
  /** One-line text when everything is fine. Default "All checks pass". */
  cleanText?: string;
  /** Hide the success row (used where a clean list says nothing useful). */
  hideWhenClean?: boolean;
}

/**
 * One merged list of only the failing checks (blocker checklist, readiness and health), critical first.
 * Clean = a single success row instead of a card.
 */
export function NeedsAttention({ items, onRepair, title = 'Needs attention', cleanText = 'All checks pass', hideWhenClean = false }: NeedsAttentionProps) {
  if (items.length === 0) {
    if (hideWhenClean) return null;
    return (
      <div className="flex min-h-12 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800" data-testid="today-all-clear">
        <CheckCircle2 size={18} className="shrink-0" aria-hidden="true" />
        {cleanText}
      </div>
    );
  }

  const ordered = [...items].sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical'));
  const hasCritical = ordered.some((item) => item.severity === 'critical');

  return (
    <TodayCard
      id="today-attention"
      title={title}
      tone={hasCritical ? 'danger' : 'warning'}
      action={onRepair ? (
        <Button variant="secondary" onClick={onRepair}><Wrench size={16} aria-hidden="true" /> Repair safe issues</Button>
      ) : undefined}
    >
      <ul className="-mx-1 divide-y divide-slate-200/70">
        {ordered.map((item) => {
          const body = (
            <>
              <AlertTriangle size={18} className={`shrink-0 ${item.severity === 'critical' ? 'text-red-600' : 'text-amber-600'}`} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="type-body flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-slate-900">
                  {item.title}
                  {item.repairable && <Badge variant="info">Repairable</Badge>}
                </span>
                {item.detail && <span className="type-caption block">{item.detail}</span>}
              </span>
              {item.to && <ChevronRight size={18} className="shrink-0 text-slate-400" aria-hidden="true" />}
            </>
          );
          const row = 'flex min-h-14 items-center gap-3 rounded-lg px-1 py-2';
          return (
            <li key={item.id}>
              {item.to ? (
                <Link to={item.to} className={`${row} transition-colors hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500`}>{body}</Link>
              ) : (
                <div className={row}>{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </TodayCard>
  );
}
