import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';
export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="surface-glass flex flex-col items-center justify-center rounded-xl border-dashed px-4 py-14 text-center">
      <div className="icon-glass-muted mb-4 flex h-14 w-14 items-center justify-center"><Icon size={26} /></div>
      <h3 className="mb-1 text-lg font-bold tracking-[-0.018em] text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mb-6 max-w-sm text-sm leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>
      {action}
    </div>
  );
}
