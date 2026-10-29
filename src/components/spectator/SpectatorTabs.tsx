import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface SpectatorTabItem {
  key: string;
  label: string;
  /** Small count badge; hidden when 0 or undefined. */
  count?: number;
  icon?: LucideIcon;
  /** Marks the tab as having live activity (red badge). */
  live?: boolean;
}

interface SpectatorTabsProps {
  tabs: SpectatorTabItem[];
  active: string;
  onChange: (key: string) => void;
  label?: string;
  /** Extra controls rendered at the end of the bar (e.g. Alerts). */
  trailing?: ReactNode;
}

/** Sticky, horizontally scrollable segmented control that jumps between spectator sections. */
export function SpectatorTabs({ tabs, active, onChange, label = 'Tournament sections', trailing }: SpectatorTabsProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'center' });
    }
  }, [active]);

  if (tabs.length === 0) return null;

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = -1;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    onChange(tabs[next].key);
    listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div
      data-testid="spectator-tabs"
      className="sp-sticky-top sticky z-20 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950"
    >
      <div className="mx-auto flex max-w-7xl items-center gap-2 px-3 py-2 sm:px-4">
        <div
          ref={listRef}
          role="tablist"
          aria-label={label}
          className="sp-scroll-x flex min-w-0 flex-1 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900"
        >
          {tabs.map((tab, index) => {
            const selected = tab.key === active;
            const Icon = tab.icon;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`sp-tab-${tab.key}`}
                aria-selected={selected}
                aria-controls="sp-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => onChange(tab.key)}
                onKeyDown={(event) => onKeyDown(event, index)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-semibold transition-colors ${
                  selected
                    ? 'bg-primary-700 text-white'
                    : 'text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {Icon && <Icon size={15} aria-hidden="true" />}
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-px text-[11px] font-bold tabular-nums leading-4 ${
                      tab.live
                        ? selected ? 'bg-white text-red-700' : 'bg-red-600 text-white'
                        : selected ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {trailing}
      </div>
    </div>
  );
}
