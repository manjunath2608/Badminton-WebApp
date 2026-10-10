import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** Section heading: 14-16px semibold with a subtle count badge. */
export function SectionHeading({ title, count, action }: { title: string; count?: number | string; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <h2 className="truncate text-sm font-semibold text-slate-900 sm:text-base dark:text-slate-100">{title}</h2>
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
    <div className="flex items-start gap-3 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-3 dark:border-slate-700 dark:bg-slate-900">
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
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-bold tracking-wide text-red-700 dark:bg-red-900/30 dark:text-red-300">
      <span className="sp-live-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export const captionChip = 'inline-flex items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300';
