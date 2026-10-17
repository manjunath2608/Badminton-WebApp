import { isValidElement, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ActionRow } from './ActionRow';
import { OverflowMenu, type OverflowItem } from '../layout/OverflowMenu';

export interface PageHeaderProps {
  /** Renders `<h2 className="type-page-title">`: the one page title. */
  title: string;
  /** One line under the title (2-line clamp). */
  description?: string;
  /** Badge next to the title. */
  status?: ReactNode;
  /** `HeaderChip` row, max 3. */
  meta?: ReactNode;
  /** Place Button / LinkButton directly; wrapped in `ActionRow align="end"`. Max 2 visible (1 primary, 1 secondary). */
  actions?: ReactNode;
  /** Everything beyond the 2 visible actions; rendered with `OverflowMenu` beside the actions. */
  overflow?: OverflowItem[];
  /** @deprecated accepted for source compatibility, NOT rendered */
  eyebrow?: string;
  /** @deprecated accepted for source compatibility, NOT rendered */
  icon?: LucideIcon;
}

/**
 * The standard page header: flat (no card chrome, accent bar, eyebrow or icon tile).
 * Row 1 title (+ status badge), row 2 description, row 3 meta chips. Actions: full width below on phones
 * (equal pairs), right-aligned on the title row from lg up.
 */
export function PageHeader({ title, description, status, meta, actions, overflow, eyebrow: _eyebrow, icon: _icon }: PageHeaderProps) {
  const overflowItems = overflow?.filter((item) => !item.hidden) ?? [];
  const hasActions = !!actions || overflowItems.length > 0;
  // A page that already built its own ActionRow keeps it (no double grid).
  const wrappedActions = actions && !(isValidElement(actions) && actions.type === ActionRow)
    ? <ActionRow align="end">{actions}</ActionRow>
    : actions;

  return (
    <div data-page-header="" className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
      <div className="min-w-0 lg:flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="type-page-title min-w-0 break-words">{title}</h2>
          {status}
        </div>
        {description && <p className="type-body mt-1 line-clamp-2 max-w-3xl text-slate-600">{description}</p>}
        {meta && <div className="mt-2 flex flex-wrap gap-1.5 sm:gap-2">{meta}</div>}
      </div>
      {hasActions && (
        <div className="flex w-full shrink-0 items-center gap-2 lg:w-auto">
          {wrappedActions && <div className="min-w-0 flex-1 lg:flex-none">{wrappedActions}</div>}
          <OverflowMenu items={overflowItems} />
        </div>
      )}
    </div>
  );
}

export function HeaderChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700">
      {children}
    </span>
  );
}
