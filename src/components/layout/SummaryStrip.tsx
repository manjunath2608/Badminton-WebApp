import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { STATUS_DOT, STATUS_LABEL, type SectionStatus } from './status';

export interface SummaryStripProps {
  icon?: LucideIcon;
  label: string;
  value: ReactNode;
  status?: SectionStatus;
  /** Right side: a Button size="sm" / LinkButton. When `to` is set, pass a non-interactive element (it sits inside the link). */
  action?: ReactNode;
  /** Makes the whole row a router `<Link>`. */
  to?: string;
}

/**
 * Read-only status row ("Registration: Open, closes ..."). Phones: the label (caption) sits above the
 * value. Meant as a one-line entry point, never as a second editor.
 */
export function SummaryStrip({ icon: Icon, label, value, status, action, to }: SummaryStripProps) {
  const body = (
    <>
      {Icon && <Icon size={18} className="shrink-0 text-slate-500" aria-hidden="true" />}
      <span className="min-w-0 flex-1">
        <span className="type-caption flex items-center gap-1.5">
          {status && <span aria-hidden="true" data-status={status} className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[status]}`} />}
          {label}
          {status && STATUS_LABEL[status] && <span className="sr-only">: {STATUS_LABEL[status]}</span>}
        </span>
        <span className="type-body block font-semibold text-slate-900">{value}</span>
      </span>
      {action && <span className="flex shrink-0 items-center gap-2">{action}</span>}
    </>
  );
  const base = 'flex min-h-12 w-full items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2';

  if (to) {
    return (
      <Link to={to} className={`${base} text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500`}>
        {body}
      </Link>
    );
  }
  return <div className={base}>{body}</div>;
}
