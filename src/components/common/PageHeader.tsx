import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  icon?: LucideIcon;
  meta?: ReactNode;
  actions?: ReactNode;
}

export function PageHeader({ eyebrow, title, description, icon: Icon, meta, actions }: PageHeaderProps) {
  return (
    <section className="surface-glass surface-glass-strong overflow-hidden rounded-xl p-4 sm:p-6">
      <div className="accent-bar absolute inset-x-0 top-0" />
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        {/* Phones: icon + title share the first row; description and chips use the full card width.
            sm and up: they stay aligned under the title. */}
        <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] lg:flex-1 items-center gap-x-3 gap-y-2 sm:items-start">
          {Icon && (
            <span className="icon-glass flex h-10 w-10 shrink-0 items-center justify-center sm:h-11 sm:w-11">
              <Icon size={20} />
            </span>
          )}
          <div className={`min-w-0 ${Icon ? '' : 'col-span-2'}`}>
            {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300">{eyebrow}</p>}
            <h2 className="mt-0.5 text-xl font-extrabold leading-tight tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:mt-1 sm:text-3xl">{title}</h2>
          </div>
          {description && <p className={`col-span-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 ${Icon ? 'sm:col-span-1 sm:col-start-2' : ''}`}>{description}</p>}
          {meta && <div className={`col-span-2 flex flex-wrap gap-1.5 sm:gap-2 ${Icon ? 'sm:col-span-1 sm:col-start-2' : ''}`}>{meta}</div>}
        </div>
        {actions && <div className="w-full shrink-0 lg:w-auto lg:[&>*]:justify-end [&>*]:min-w-0">{actions}</div>}
      </div>
    </section>
  );
}

export function HeaderChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-h-8 max-w-full items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
      {children}
    </span>
  );
}
