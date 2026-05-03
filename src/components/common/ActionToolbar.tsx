import { ReactNode } from 'react';

interface ActionToolbarProps {
  title?: string;
  description?: string;
  filters?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function ActionToolbar({ title, description, filters, actions, className = '' }: ActionToolbarProps) {
  return (
    <div className={`rounded-lg border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        {(title || description) && (
          <div className="min-w-0">
            {title && <h3 className="text-sm font-bold tracking-tight text-slate-950 dark:text-slate-100">{title}</h3>}
            {description && <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>}
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          {filters && <div className="min-w-0 flex-1 overflow-x-auto sm:flex-none">{filters}</div>}
          {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
        </div>
      </div>
    </div>
  );
}
