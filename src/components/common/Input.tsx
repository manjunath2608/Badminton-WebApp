import { InputHTMLAttributes, forwardRef } from 'react';
interface P extends InputHTMLAttributes<HTMLInputElement> { label?: string; error?: string; }
export const Input = forwardRef<HTMLInputElement, P>(({ label, error, className = '', ...props }, ref) => (
  <div className="space-y-1.5">
    {label && <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">{label}{props.required && <span className="text-red-500 ml-0.5">*</span>}</label>}
    <input ref={ref} className={`w-full min-h-11 px-3.5 py-2.5 rounded-xl border text-sm transition-all duration-200 outline-none dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 ${error ? 'border-red-300 dark:border-red-600 focus:border-red-500 focus:ring-2 focus:ring-red-100' : 'border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40'} placeholder:text-slate-400 hover:border-slate-300 dark:hover:border-slate-500 ${className}`} {...props} />
    {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
  </div>
));
Input.displayName = 'Input';
