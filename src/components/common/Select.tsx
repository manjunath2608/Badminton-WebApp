import { SelectHTMLAttributes } from 'react';
export function Select({ label, error, options, className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string; options: { value: string; label: string }[] }) {
  return (
    <div className="space-y-1.5">
      {label && <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300">{label}</label>}
      <select className={`min-h-11 w-full cursor-pointer rounded-lg border border-white/70 bg-white/72 px-3.5 py-2.5 text-sm text-slate-950 shadow-sm shadow-slate-950/5 outline-none backdrop-blur transition-all duration-150 hover:border-primary-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-700/70 dark:bg-slate-950/72 dark:text-slate-100 dark:hover:border-primary-700 dark:focus:ring-primary-900/40 dark:disabled:bg-slate-900 ${className}`} {...props}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
