import { InputHTMLAttributes, forwardRef } from 'react';
interface P extends InputHTMLAttributes<HTMLInputElement> { label?: string; error?: string; }
export const Input = forwardRef<HTMLInputElement, P>(({ label, error, className = '', ...props }, ref) => (
  <div className="space-y-1.5">
    {label && <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300">{label}{props.required && <span className="ml-0.5 text-red-500">*</span>}</label>}
    <input ref={ref} className={`min-h-11 w-full rounded-lg border bg-white/72 px-3.5 py-2.5 text-sm text-slate-950 shadow-sm shadow-slate-950/5 outline-none backdrop-blur transition-all duration-150 placeholder:text-slate-400 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:bg-slate-950/72 dark:text-slate-100 dark:placeholder:text-slate-500 dark:disabled:bg-slate-900 ${error ? 'border-red-300 focus:border-red-500 focus:ring-2 focus:ring-red-100 dark:border-red-700 dark:focus:ring-red-900/40' : 'border-white/70 hover:border-primary-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-slate-700/70 dark:hover:border-primary-700 dark:focus:ring-primary-900/40'} ${className}`} {...props} />
    {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
  </div>
));
Input.displayName = 'Input';
