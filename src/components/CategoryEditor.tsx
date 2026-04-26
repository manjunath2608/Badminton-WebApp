import { useState } from 'react';
import { CategoryConfig, SkillTier } from '../types';
import { categoryDisplayName, makeCategoryId, formatSkillTier, CATEGORY_QUICK_ADD } from '../types/category';
import { Plus, Trash2, GripVertical, Sparkles, Tag } from 'lucide-react';

interface Props {
  categories: CategoryConfig[];
  onChange: (next: CategoryConfig[]) => void;
}

const TIERS: { value: SkillTier | ''; label: string }[] = [
  { value: '', label: 'No tier' },
  { value: 'starter', label: 'Starter' },
  { value: 'beginner_plus', label: 'Beginner+' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'open', label: 'Open' },
];

/** Tier-themed color tokens */
const tierColors = (tier?: SkillTier) => {
  switch (tier) {
    case 'starter':       return 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-700/50';
    case 'beginner_plus': return 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300 border-sky-200 dark:border-sky-700/50';
    case 'intermediate':  return 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 border-amber-200 dark:border-amber-700/50';
    case 'open':          return 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 border-purple-200 dark:border-purple-700/50';
    default:              return 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-600/50';
  }
};

export function CategoryEditor({ categories, onChange }: Props) {
  const [newName, setNewName] = useState('');
  const [newTier, setNewTier] = useState<SkillTier | ''>('');

  const handleAdd = (name?: string, tier?: SkillTier | '') => {
    const finalName = (name ?? newName).trim();
    if (!finalName) return;
    if (categories.some(c => categoryDisplayName(c).toLowerCase() === finalName.toLowerCase())) return;
    const cat: CategoryConfig = {
      id: makeCategoryId(),
      name: finalName,
      isActive: true,
      ...(tier ?? newTier ? { skillTier: (tier ?? newTier) as SkillTier } : {}),
    };
    onChange([...categories, cat]);
    setNewName(''); setNewTier('');
  };

  const handleRemove = (id: string) => onChange(categories.filter(c => c.id !== id));
  const handleRename = (id: string, name: string) => onChange(categories.map(c => c.id === id ? { ...c, name } : c));
  const handleTier = (id: string, tier: SkillTier | '') => onChange(categories.map(c => c.id === id ? { ...c, skillTier: tier ? (tier as SkillTier) : undefined } : c));
  const handleToggle = (id: string) => onChange(categories.map(c => c.id === id ? { ...c, isActive: !c.isActive } : c));

  const activeCount = categories.filter(c => c.isActive).length;

  return (
    <div className="space-y-4">
      {/* Existing categories list */}
      {categories.length > 0 && (
        <div className="space-y-2">
          {categories.map(cat => (
            <div key={cat.id} className={`flex items-center gap-2 p-2.5 rounded-lg border transition-colors ${cat.isActive ? 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700' : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700 opacity-60'}`}>
              <button
                type="button"
                onClick={() => handleToggle(cat.id)}
                className={`shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${cat.isActive ? 'bg-primary-600 border-primary-600' : 'bg-white dark:bg-slate-700 border-slate-300 dark:border-slate-500'}`}
                title={cat.isActive ? 'Active — click to disable' : 'Disabled — click to activate'}
              >
                {cat.isActive && <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="3"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
              </button>
              <GripVertical size={14} className="text-slate-300 dark:text-slate-600 shrink-0" />
              <input
                value={cat.name ?? cat.label ?? ''}
                onChange={(e) => handleRename(cat.id, e.target.value)}
                placeholder="Category name"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md border border-transparent hover:border-slate-200 dark:hover:border-slate-600 focus:border-primary-400 dark:focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/30 outline-none bg-transparent text-sm font-medium text-slate-800 dark:text-slate-200"
              />
              <select
                value={cat.skillTier || ''}
                onChange={(e) => handleTier(cat.id, e.target.value as SkillTier | '')}
                className={`shrink-0 text-xs font-medium px-2 py-1 rounded-md border ${tierColors(cat.skillTier)} cursor-pointer`}
              >
                {TIERS.map(t => <option key={t.value} value={t.value}>{t.label || 'No tier'}</option>)}
              </select>
              <button
                type="button"
                onClick={() => handleRemove(cat.id)}
                className="shrink-0 p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                title="Remove category"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Add new */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAdd(); } }}
          placeholder="e.g. Mixed Doubles, Men's A"
          className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none bg-white dark:bg-slate-900 dark:text-slate-100"
        />
        <select
          value={newTier}
          onChange={(e) => setNewTier(e.target.value as SkillTier | '')}
          className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm bg-white dark:bg-slate-900 dark:text-slate-100 sm:w-44"
        >
          {TIERS.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <button
          type="button"
          onClick={() => handleAdd()}
          disabled={!newName.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 disabled:bg-slate-300 dark:disabled:bg-slate-600 text-white text-sm font-medium transition-colors disabled:cursor-not-allowed"
        >
          <Plus size={16} /> Add
        </button>
      </div>

      {/* Quick add suggestions */}
      <div>
        <div className="flex items-center gap-1.5 mb-2 text-xs text-slate-500 dark:text-slate-400">
          <Sparkles size={12} /> Quick add
        </div>
        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_QUICK_ADD.filter(q => !categories.some(c => categoryDisplayName(c).toLowerCase() === q.name.toLowerCase())).map(q => (
            <button
              key={q.name}
              type="button"
              onClick={() => handleAdd(q.name, q.skillTier ?? '')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:border-primary-300 dark:hover:border-primary-600 text-xs text-slate-600 dark:text-slate-300 transition-colors"
            >
              <Plus size={11} /> {q.name}
              {q.skillTier && <span className="ml-1 text-[10px] text-slate-400">{formatSkillTier(q.skillTier)}</span>}
            </button>
          ))}
        </div>
      </div>

      {/* Status hint */}
      {categories.length === 0 ? (
        <div className="flex items-start gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
          <Tag size={14} className="shrink-0 mt-0.5" />
          <span>Add at least one category to start (e.g. <em>Men's Doubles</em>, <em>Mixed Doubles</em>). Each category runs its own complete tournament — registration, groups, knockout.</span>
        </div>
      ) : activeCount === 0 ? (
        <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 p-2.5 rounded-lg">
          At least one category needs to be active. Tap the checkbox on the left of a row to enable.
        </p>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {activeCount} active {activeCount === 1 ? 'category' : 'categories'} · Each runs its own complete flow.
        </p>
      )}
    </div>
  );
}
