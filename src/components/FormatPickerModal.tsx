import { Modal } from './common/Modal';
import { Badge } from './common/Badge';
import { TournamentFormat, FORMAT_META } from '../types';
import { Trophy, Layers, Target, Zap, Shuffle, Repeat, Settings, Lock } from 'lucide-react';
import { LucideIcon } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  current: TournamentFormat | undefined;
  onChange: (format: TournamentFormat) => void;
}

const ICONS: Record<TournamentFormat, LucideIcon> = {
  pool_to_bracket: Trophy,
  round_robin: Repeat,
  pool_to_round_robin_playoff: Target,
  single_elimination: Zap,
  double_elimination: Shuffle,
  swiss_ladder: Layers,
  custom: Settings,
};

const ORDERED: TournamentFormat[] = [
  'pool_to_bracket',
  'round_robin',
  'pool_to_round_robin_playoff',
  'single_elimination',
  'double_elimination',
  'swiss_ladder',
  'custom',
];

export function FormatPickerModal({ isOpen, onClose, current, onChange }: Props) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Select Format" size="xl">
      <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">Choose how teams will play each other. You can change this later before play starts.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {ORDERED.map((f) => {
          const meta = FORMAT_META[f];
          const Icon = ICONS[f];
          const selected = current === f;
          const disabled = !meta.available;
          return (
            <button
              key={f}
              type="button"
              disabled={disabled}
              onClick={() => { if (!disabled) { onChange(f); onClose(); } }}
              className={`group relative text-left p-4 rounded-xl border-2 transition-all ${
                disabled
                  ? 'border-slate-200 dark:border-slate-600 bg-slate-50/60 dark:bg-slate-700/40 opacity-60 cursor-not-allowed'
                  : selected
                  ? 'border-primary-500 dark:border-primary-400 bg-primary-50 dark:bg-primary-900/30 ring-2 ring-primary-200 dark:ring-primary-800/50'
                  : 'border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700/60 hover:border-primary-300 dark:hover:border-primary-500 hover:bg-primary-50/30 dark:hover:bg-slate-700'
              }`}
            >
              {meta.recommended && !disabled && (
                <Badge variant="success" size="sm" className="absolute top-2 right-2">Recommended</Badge>
              )}
              {disabled && (
                <Badge variant="default" size="sm" className="absolute top-2 right-2"><Lock size={10} className="inline mr-0.5" /> Coming soon</Badge>
              )}
              <div className="flex items-center gap-2.5 mb-2">
                <span className={`flex items-center justify-center w-9 h-9 rounded-lg ${
                  disabled
                    ? 'bg-slate-100 dark:bg-slate-700 text-slate-400'
                    : selected
                    ? 'bg-primary-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                }`}>
                  <Icon size={18} />
                </span>
                <span className={`font-semibold text-sm ${selected ? 'text-primary-700 dark:text-primary-300' : 'text-slate-900 dark:text-slate-100'}`}>{meta.label}</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">{meta.description}</p>
              {disabled && meta.unavailableReason && (
                <p className="mt-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">{meta.unavailableReason}</p>
              )}
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
