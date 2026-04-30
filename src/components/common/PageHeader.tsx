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
    <section className="relative overflow-hidden rounded-[1.75rem] border border-white/70 bg-white/76 p-5 shadow-[0_22px_60px_rgba(15,23,42,0.10)] backdrop-blur-xl dark:border-slate-700/70 dark:bg-slate-900/72 sm:p-6">
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-r from-primary-100/85 via-white/10 to-amber-100/65 dark:from-primary-900/26 dark:via-slate-900/0 dark:to-amber-900/16" />
      <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && (
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-100 text-primary-700 dark:bg-primary-900/35 dark:text-primary-300">
              <Icon size={22} />
            </span>
          )}
          <div className="min-w-0">
            {eyebrow && <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">{eyebrow}</p>}
            <h2 className="mt-1 text-2xl font-black tracking-tight text-slate-950 dark:text-slate-100 sm:text-3xl">{title}</h2>
            {description && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300">{description}</p>}
            {meta && <div className="mt-3 flex flex-wrap gap-2">{meta}</div>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
    </section>
  );
}

export function HeaderChip({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/85 px-3 py-1.5 text-xs font-semibold text-slate-600 shadow-sm shadow-slate-900/5 dark:border-slate-700 dark:bg-slate-800/85 dark:text-slate-300">
      {children}
    </span>
  );
}
