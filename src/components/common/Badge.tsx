import { ReactNode } from 'react';
const v: Record<string, string> = {
  default: 'border-white/70 bg-white/60 text-slate-700 backdrop-blur dark:border-slate-700/70 dark:bg-slate-800/60 dark:text-slate-300',
  success: 'border-emerald-200/80 bg-emerald-100/80 text-emerald-700 backdrop-blur dark:border-emerald-800/60 dark:bg-emerald-900/35 dark:text-emerald-300',
  warning: 'border-amber-200/80 bg-amber-100/80 text-amber-700 backdrop-blur dark:border-amber-800/60 dark:bg-amber-900/35 dark:text-amber-300',
  danger: 'border-red-200/80 bg-red-100/80 text-red-700 backdrop-blur dark:border-red-800/60 dark:bg-red-900/35 dark:text-red-300',
  info: 'border-sky-200/80 bg-sky-100/80 text-sky-700 backdrop-blur dark:border-sky-800/60 dark:bg-sky-900/35 dark:text-sky-300',
  purple: 'border-purple-200/80 bg-purple-100/80 text-purple-700 backdrop-blur dark:border-purple-800/60 dark:bg-purple-900/35 dark:text-purple-300',
  live: 'border-red-200/80 bg-red-100/80 text-red-700 backdrop-blur dark:border-red-800/60 dark:bg-red-900/35 dark:text-red-300',
  owner: 'border-amber-200/80 bg-amber-100/80 text-amber-800 backdrop-blur dark:border-amber-800/60 dark:bg-amber-900/35 dark:text-amber-200',
  admin: 'border-sky-200/80 bg-sky-100/80 text-sky-800 backdrop-blur dark:border-sky-800/60 dark:bg-sky-900/35 dark:text-sky-200',
  editor: 'border-emerald-200/80 bg-emerald-100/80 text-emerald-800 backdrop-blur dark:border-emerald-800/60 dark:bg-emerald-900/35 dark:text-emerald-200',
  scorekeeper: 'border-indigo-200/80 bg-indigo-100/80 text-indigo-800 backdrop-blur dark:border-indigo-800/60 dark:bg-indigo-900/35 dark:text-indigo-200',
};
export function Badge({ children, variant = 'default', size = 'sm', className = '' }: { children: ReactNode; variant?: string; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-semibold leading-none shadow-sm shadow-slate-950/5 ${v[variant] || v.default} ${size === 'sm' ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-sm'} ${className}`}>
      {variant === 'live' && <span className="h-1.5 w-1.5 rounded-full bg-red-500 animate-pulse-live" />}
      {children}
    </span>
  );
}
