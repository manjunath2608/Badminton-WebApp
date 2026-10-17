import { SelectHTMLAttributes, useId } from 'react';
export function Select({ label, error, options, className = '', id, ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string; options: { value: string; label: string }[] }) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className="space-y-1.5">
      {label && <label htmlFor={selectId} className="block text-sm font-semibold text-slate-700 dark:text-slate-300">{label}</label>}
      <select id={selectId} className={`min-h-11 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base text-slate-950 sm:text-sm shadow-sm shadow-slate-950/5 outline-none transition-[border-color,box-shadow] duration-150 hover:border-slate-300 focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:border-slate-700/70 dark:bg-slate-950/72 dark:text-slate-100 dark:hover:border-primary-700 dark:focus:ring-primary-900/40 dark:disabled:bg-slate-900 ${className}`} {...props}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}
