export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BASE = 'inline-flex items-center justify-center rounded-lg text-center font-semibold sm:whitespace-nowrap tracking-[-0.005em] transition-[background-color,border-color,box-shadow,color,transform] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:pointer-events-none disabled:opacity-50 active:translate-y-px active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:transform-none [&>svg]:shrink-0';
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_1px_2px_rgb(15_23_42/0.16)] hover:bg-primary-700 active:bg-primary-800 focus-visible:ring-primary-500',
  secondary: 'border border-slate-200 bg-white text-slate-700 shadow-sm shadow-slate-950/5 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 active:bg-slate-100 focus-visible:ring-primary-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-primary-700 dark:hover:text-slate-50',
  danger: 'bg-danger-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(15_23_42/0.16)] hover:bg-danger-700 active:bg-red-800 focus-visible:ring-red-500',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 active:bg-slate-200 focus-visible:ring-slate-400 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100',
  success: 'bg-emerald-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(15_23_42/0.16)] hover:bg-emerald-700 active:bg-emerald-800 focus-visible:ring-emerald-500',
};
const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-10 px-3 py-1.5 text-xs gap-1.5 sm:min-h-9',
  md: 'min-h-11 px-4 py-2 text-sm gap-2 sm:min-h-10',
  lg: 'min-h-12 px-5 py-3 text-base gap-2',
};

/**
 * The one source of truth for button geometry: 44px primary (md/lg), 40px dense (sm) on phones,
 * 40px / 36px from sm up. Anything that is not a <button> (an <a> link) must use these classes
 * (via LinkButton) so every action looks and measures the same.
 */
export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className = '') {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${className}`.trim();
}
