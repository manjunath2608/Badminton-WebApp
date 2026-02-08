import { SelectHTMLAttributes } from 'react';
export function Select({ label, error, options, className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; error?: string; options: { value: string; label: string }[] }) {
  return (
    <div className="space-y-1.5">
      {label && <label className="block text-sm font-medium text-slate-700">{label}</label>}
      <select className={`w-full px-3.5 py-2.5 rounded-xl border text-sm border-slate-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 outline-none bg-white hover:border-slate-300 transition-all duration-200 cursor-pointer ${className}`} {...props}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
