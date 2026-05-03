import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';
export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700"><Icon size={26} className="text-slate-500 dark:text-slate-400" /></div>
      <h3 className="mb-1 text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mb-6 max-w-sm text-sm leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>
      {action}
    </div>
  );
}
