import { ReactNode } from 'react';
const v: Record<string, string> = {
  default: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  success: 'border-green-200 bg-green-100 text-green-700 dark:border-green-800/60 dark:bg-green-900/35 dark:text-green-300',
  warning: 'border-amber-200 bg-amber-100 text-amber-700 dark:border-amber-800/60 dark:bg-amber-900/35 dark:text-amber-300',
  danger: 'border-red-200 bg-red-100 text-red-700 dark:border-red-800/60 dark:bg-red-900/35 dark:text-red-300',
  info: 'border-blue-200 bg-blue-100 text-blue-700 dark:border-blue-800/60 dark:bg-blue-900/35 dark:text-blue-300',
  purple: 'border-purple-200 bg-purple-100 text-purple-700 dark:border-purple-800/60 dark:bg-purple-900/35 dark:text-purple-300',
  live: 'border-red-200 bg-red-100 text-red-700 dark:border-red-800/60 dark:bg-red-900/35 dark:text-red-300',
  owner: 'border-amber-200 bg-amber-100 text-amber-800 dark:border-amber-800/60 dark:bg-amber-900/35 dark:text-amber-200',
  admin: 'border-blue-200 bg-blue-100 text-blue-800 dark:border-blue-800/60 dark:bg-blue-900/35 dark:text-blue-200',
  editor: 'border-emerald-200 bg-emerald-100 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-900/35 dark:text-emerald-200',
  scorekeeper: 'border-indigo-200 bg-indigo-100 text-indigo-800 dark:border-indigo-800/60 dark:bg-indigo-900/35 dark:text-indigo-200',
};
export function Badge({ children, variant = 'default', size = 'sm', className = '' }: { children: ReactNode; variant?: string; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border font-semibold ${v[variant] || v.default} ${size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'} ${className}`}>
      {variant === 'live' && <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse-live" />}
      {children}
    </span>
  );
}
