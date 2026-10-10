import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { formatSkillLevel } from '../../utils/formatters';
import type { SkillLevel } from '../../types';

/** Section heading: icon chip, semibold title, count badge and an optional right-hand action. */
export function SectionHeading({ title, count, icon: Icon, action }: { title: string; count?: number | string; icon?: LucideIcon; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        {Icon && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300" aria-hidden="true">
            <Icon size={15} />
          </span>
        )}
        <h2 className="truncate text-base font-semibold text-slate-900 sm:text-lg dark:text-slate-100">{title}</h2>
        {count !== undefined && count !== '' && (
          <span className="rounded-full bg-slate-200 px-2 py-px text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {count}
          </span>
        )}
      </div>
      {action}
    </div>
  );
}

export function EmptyNote({ icon: Icon, title, detail }: { icon: LucideIcon; title: string; detail?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-900">
      <Icon size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-slate-500 dark:text-slate-400" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{title}</p>
        {detail && <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{detail}</p>}
      </div>
    </div>
  );
}

export function LivePill({ label = 'LIVE' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-red-800 dark:bg-red-900/30 dark:text-red-300">
      <span className="sp-live-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

const SKILL_DOT: Record<SkillLevel, string> = {
  beginner: 'bg-green-600',
  intermediate: 'bg-amber-500',
  advanced: 'bg-red-600',
};

/** Small skill-level chip (coloured dot + label). Renders nothing without a level. */
export function SkillBadge({ level, dotOnly = false }: { level?: SkillLevel; dotOnly?: boolean }) {
  if (!level) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-px text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300" title={dotOnly ? formatSkillLevel(level) : undefined}>
      <span className={`h-1.5 w-1.5 rounded-full ${SKILL_DOT[level]}`} aria-hidden="true" />
      {dotOnly ? <span className="sr-only">{formatSkillLevel(level)}</span> : formatSkillLevel(level)}
    </span>
  );
}

export const captionChip = 'inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300';

/** Flat card surface shared by the spectator sections. */
export const cardSurface = 'rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900';

/** Renders the first `preview` items and a "Show all N" toggle for the rest. */
export function ExpandableList<T>({ items, preview, render, className }: { items: T[]; preview: number; render: (item: T) => ReactNode; className?: string }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? items : items.slice(0, preview);
  return (
    <>
      <div className={className}>{visible.map(render)}</div>
      {items.length > preview && (
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-3 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          {showAll ? <>Show fewer <ChevronUp size={15} aria-hidden="true" /></> : <>Show all {items.length} <ChevronDown size={15} aria-hidden="true" /></>}
        </button>
      )}
    </>
  );
}
