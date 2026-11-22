import { ButtonHTMLAttributes, ReactNode } from 'react';

interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Required: an icon-only control has no visible text. */
  'aria-label': string;
  children: ReactNode;
  /** md = 44px (primary), sm = 40px (dense secondary). Both meet the touch-target scale. */
  size?: 'sm' | 'md';
  variant?: 'ghost' | 'outline' | 'danger';
}

/**
 * The one icon-only button. Square touch target (44px, or 40px when dense), icon 16-18px.
 * Use instead of ad-hoc `<button className="p-1.5 ...">` so every icon action has the same size,
 * radius and focus ring.
 */
export function IconButton({ size = 'md', variant = 'ghost', className = '', type = 'button', children, ...props }: IconButtonProps) {
  const sizes = { md: 'h-11 w-11', sm: 'h-10 w-10' };
  const variants = {
    ghost: 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200 focus-visible:ring-slate-400',
    outline: 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 active:bg-slate-100 focus-visible:ring-primary-500',
    danger: 'text-slate-500 hover:bg-red-50 hover:text-red-700 active:bg-red-100 focus-visible:ring-red-500',
  };
  return (
    <button
      type={type}
      className={`neu-icon inline-flex shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none [&>svg]:shrink-0 ${sizes[size]} ${variants[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
