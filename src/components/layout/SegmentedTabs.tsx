import type { LucideIcon } from 'lucide-react';
import { HorizontalScroller } from '../common/HorizontalScroller';

export interface SegmentedItem<K extends string> {
  key: K;
  label: string;
  /** Only for "needs attention" numbers; rendered as an amber pill. */
  count?: number;
  icon?: LucideIcon;
  hidden?: boolean;
}

export interface SegmentedTabsProps<K extends string> {
  items: SegmentedItem<K>[];
  value: K;
  onChange: (key: K) => void;
  /** aria-label of the group. */
  label: string;
  className?: string;
}

const GRID_COLS: Record<number, string> = { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' };

/**
 * Sub-views on one page. A `role="group"` of `<button aria-pressed>` (the same semantics the
 * Requests / Partners control had, so existing tests keep working).
 * 3 or fewer visible items: an equal-width segmented control (44px). More than 3: scrollable chips.
 */
export function SegmentedTabs<K extends string>({ items, value, onChange, label, className = '' }: SegmentedTabsProps<K>) {
  const visible = items.filter((item) => !item.hidden);
  const segmented = visible.length <= 3;

  const buttons = visible.map((item) => {
    const selected = item.key === value;
    const Icon = item.icon;
    const shape = segmented
      ? `min-h-11 rounded-md px-2 sm:px-4 ${selected ? 'bg-white text-primary-800 shadow-sm' : 'text-slate-600 hover:bg-white/60'}`
      : `min-h-11 shrink-0 whitespace-nowrap rounded-lg border px-4 ${selected ? 'border-primary-600 bg-primary-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-primary-300'}`;
    return (
      <button
        key={item.key}
        type="button"
        aria-pressed={selected}
        onClick={() => onChange(item.key)}
        className={`inline-flex items-center justify-center gap-1.5 text-center text-sm font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 motion-reduce:transition-none ${shape}`}
      >
        {Icon && <Icon size={16} className="shrink-0" aria-hidden="true" />}
        <span className="min-w-0">{item.label}</span>
        {item.count !== undefined && (
          <span
            data-testid={`segment-count-${item.key}`}
            className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold tabular-nums text-amber-800"
          >
            {item.count}
          </span>
        )}
      </button>
    );
  });

  if (segmented) {
    return (
      <div
        role="group"
        aria-label={label}
        className={`grid ${GRID_COLS[Math.max(1, visible.length)]} gap-1 rounded-lg bg-slate-100 p-1 ${className}`.trim()}
      >
        {buttons}
      </div>
    );
  }

  return (
    <HorizontalScroller className={className}>
      <div role="group" aria-label={label} className="flex w-max min-w-full gap-2">
        {buttons}
      </div>
    </HorizontalScroller>
  );
}
