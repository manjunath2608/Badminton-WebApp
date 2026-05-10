import { ButtonHTMLAttributes, ReactNode } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
  size?: 'sm' | 'md' | 'lg';
  children: ReactNode;
  loading?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  children,
  loading,
  disabled,
  className = '',
  ...props
}: ButtonProps) {
  const base = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg font-semibold transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-950 disabled:pointer-events-none disabled:opacity-50 motion-safe:hover:-translate-y-0.5 active:translate-y-px';
  const variants: Record<string, string> = {
    primary: 'border border-white/25 bg-[linear-gradient(135deg,#0d9488,#0ea5e9_55%,#f59e0b)] text-white shadow-lg shadow-primary-900/20 hover:shadow-xl hover:saturate-110 focus-visible:ring-primary-500',
    secondary: 'border border-white/70 bg-white/60 text-slate-700 shadow-sm shadow-slate-950/5 backdrop-blur hover:border-primary-200 hover:bg-white/90 hover:text-slate-950 hover:shadow-md focus-visible:ring-primary-500 dark:border-slate-700/70 dark:bg-slate-800/60 dark:text-slate-200 dark:hover:border-primary-700 dark:hover:bg-slate-800/85 dark:hover:text-slate-50',
    danger: 'border border-red-400/20 bg-[linear-gradient(135deg,#dc2626,#ef4444_58%,#f97316)] text-white shadow-lg shadow-red-900/20 hover:shadow-xl hover:saturate-110 focus-visible:ring-red-500',
    ghost: 'text-slate-600 hover:bg-white/60 hover:text-slate-950 hover:shadow-sm focus-visible:ring-slate-400 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-slate-100',
    success: 'border border-emerald-400/20 bg-[linear-gradient(135deg,#059669,#22c55e_56%,#84cc16)] text-white shadow-lg shadow-emerald-900/20 hover:shadow-xl hover:saturate-110 focus-visible:ring-emerald-500',
  };
  const sizes: Record<string, string> = {
    sm: 'min-h-9 px-3 py-1.5 text-xs gap-1.5',
    md: 'min-h-10 px-4 py-2 text-sm gap-2',
    lg: 'min-h-12 px-5 py-3 text-base gap-2',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && (
        <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" aria-hidden="true">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      )}
      {children}
    </button>
  );
}
