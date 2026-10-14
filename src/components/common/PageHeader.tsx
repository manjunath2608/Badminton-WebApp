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
    <section className="surface-glass surface-glass-strong rounded-xl p-4 sm:p-6">
      <div className="accent-bar absolute inset-x-0 top-0" />
      <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <span className="icon-glass flex h-10 w-10 shrink-0 items-center justify-center sm:h-11 sm:w-11">
              <Icon size={20} />
            </span>
          )}
          <div className="min-w-0">
            {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300">{eyebrow}</p>}
            <h2 className="mt-1 text-xl font-extrabold leading-tight tracking-[-0.025em] text-slate-950 dark:text-slate-50 sm:text-3xl">{title}</h2>
            {description && <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:mt-2">{description}</p>}
            {meta && <div className="mt-3 flex flex-wrap gap-1.5 sm:gap-2">{meta}</div>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2 lg:justify-end [&>*]:min-w-0">{actions}</div>}
      </div>
    </section>
  );
}

export function HeaderChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm shadow-slate-950/5 dark:border-slate-700/70 dark:bg-slate-800/60 dark:text-slate-200">
      {children}
    </span>
  );
}
