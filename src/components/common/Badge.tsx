import { ReactNode } from 'react';
const v: Record<string, string> = {
  default: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300', success: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
  warning: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400', danger: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400',
  info: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400', purple: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400', live: 'bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400',
};
export function Badge({ children, variant = 'default', size = 'sm', className = '' }: { children: ReactNode; variant?: string; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-medium rounded-full ${v[variant] || v.default} ${size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'} ${className}`}>
      {variant === 'live' && <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse-live" />}
      {children}
    </span>
  );
}
