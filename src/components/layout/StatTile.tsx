import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';

export interface StatTileProps {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  icon?: LucideIcon;
  /** Renders the tile as a router `<Link>`. */
  to?: string;
  /** Renders the tile as a `<button>` (ignored when `to` is set). */
  onClick?: () => void;
  'data-testid'?: string;
}

const TONE: Record<NonNullable<StatTileProps['tone']>, { box: string; text: string }> = {
  neutral: { box: 'border-slate-200 bg-white text-slate-900', text: 'text-slate-500' },
  success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-800', text: 'text-emerald-800' },
  warning: { box: 'border-amber-200 bg-amber-50 text-amber-900', text: 'text-amber-900' },
  danger: { box: 'border-red-200 bg-red-50 text-red-800', text: 'text-red-800' },
  info: { box: 'border-sky-200 bg-sky-50 text-sky-900', text: 'text-sky-900' },
};

/**
 * A number with a label (and optional hint). Use in `grid grid-cols-2 gap-2 md:grid-cols-4`.
 * Becomes a link (`to`) or a button (`onClick`) when interactive.
 */
export function StatTile({ label, value, hint, tone = 'neutral', icon: Icon, to, onClick, 'data-testid': testId }: StatTileProps) {
  const { box, text } = TONE[tone];
  const interactive = !!to || !!onClick;
  const className = `block min-h-[72px] w-full rounded-lg border px-3 py-2 text-left ${box} ${
    interactive ? 'transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500' : ''
  }`;
  const content = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="type-stat block">{value}</span>
        {Icon && <Icon size={16} className={`shrink-0 ${text}`} aria-hidden="true" />}
      </span>
      <span className={`type-caption mt-1 block font-semibold ${text}`}>{label}</span>
      {hint && <span className={`type-caption block ${text}`}>{hint}</span>}
    </>
  );

  if (to) return <Link to={to} className={className} data-testid={testId}>{content}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className={className} data-testid={testId}>{content}</button>;
  return <div className={className} data-testid={testId}>{content}</div>;
}
