import { ReactNode } from 'react';

// Soft-tinted pills: 50-level fill, 700/800-level text (WCAG AA on the tint), hairline ring,
// and a leading status dot that inherits the text colour.
const v: Record<string, string> = {
  default: 'bg-slate-100 text-slate-700 ring-slate-200',
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200/80',
  warning: 'bg-amber-50 text-amber-800 ring-amber-200/80',
  danger: 'bg-red-50 text-red-700 ring-red-200/80',
  info: 'bg-sky-50 text-sky-800 ring-sky-200/80',
  purple: 'bg-purple-50 text-purple-800 ring-purple-200/80',
  live: 'bg-red-50 text-red-700 ring-red-200/80',
  owner: 'bg-amber-50 text-amber-800 ring-amber-200/80',
  admin: 'bg-sky-50 text-sky-800 ring-sky-200/80',
  editor: 'bg-emerald-50 text-emerald-800 ring-emerald-200/80',
  scorekeeper: 'bg-indigo-50 text-indigo-800 ring-indigo-200/80',
};
export function Badge({ children, variant = 'default', size = 'sm', className = '' }: { children: ReactNode; variant?: string; size?: 'sm' | 'md'; className?: string }) {
  return (
    <span className={`inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded-full font-semibold leading-none ring-1 ring-inset ${v[variant] || v.default} ${size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-sm'} ${className}`}>
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 shrink-0 rounded-full bg-current ${variant === 'live' ? 'animate-pulse-live opacity-100' : 'opacity-70'}`}
      />
      {children}
    </span>
  );
}
