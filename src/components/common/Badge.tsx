import { ReactNode } from 'react';
const v: Record<string, string> = {
  default: 'bg-slate-100 text-slate-700', success: 'bg-green-100 text-green-700',
  warning: 'bg-amber-100 text-amber-700', danger: 'bg-red-100 text-red-700',
  info: 'bg-blue-100 text-blue-700', purple: 'bg-purple-100 text-purple-700', live: 'bg-red-100 text-red-600',
};
export function Badge({ children, variant = 'default', size = 'sm' }: { children: ReactNode; variant?: string; size?: 'sm' | 'md' }) {
  return (
    <span className={`inline-flex items-center gap-1 font-medium rounded-full ${v[variant] || v.default} ${size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm'}`}>
      {variant === 'live' && <span className="w-1.5 h-1.5 bg-red-500 rounded-full animate-pulse-live" />}
      {children}
    </span>
  );
}
