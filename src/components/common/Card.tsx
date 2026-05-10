import { ReactNode } from 'react';

export function Card({ children, className = '', padding = true }: { children: ReactNode; className?: string; padding?: boolean }) {
  return (
    <div className={`rounded-lg border border-slate-200/80 bg-white/95 shadow-sm shadow-slate-950/5 transition-all duration-200 dark:border-slate-800/90 dark:bg-slate-900/95 ${padding ? 'p-5 sm:p-6' : ''} ${className}`}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h3 className="text-base font-bold leading-6 tracking-tight text-slate-950 dark:text-slate-100">{title}</h3>
        {subtitle && <p className="mt-1 text-sm leading-relaxed text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  );
}
