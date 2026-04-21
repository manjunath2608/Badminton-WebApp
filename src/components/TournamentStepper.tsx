import { TournamentStatus } from '../types';
import { Settings, Users, Grid3X3, Trophy, CheckCircle } from 'lucide-react';

const steps = [
  { key: 'setup' as TournamentStatus, label: 'Setup', icon: Settings },
  { key: 'registration' as TournamentStatus, label: 'Registration', icon: Users },
  { key: 'group_stage' as TournamentStatus, label: 'Group Stage', icon: Grid3X3 },
  { key: 'knockout' as TournamentStatus, label: 'Knockout', icon: Trophy },
  { key: 'completed' as TournamentStatus, label: 'Completed', icon: CheckCircle },
];

const statusOrder: Record<TournamentStatus, number> = {
  setup: 0,
  registration: 1,
  group_stage: 2,
  knockout: 3,
  completed: 4,
};

interface TournamentStepperProps {
  status: TournamentStatus;
}

export function TournamentStepper({ status }: TournamentStepperProps) {
  const currentIndex = statusOrder[status];

  return (
    <div className="px-5 py-3">
      <div className="space-y-0">
        {steps.map((step, i) => {
          const isCompleted = i < currentIndex;
          const isCurrent = i === currentIndex;
          const isFuture = i > currentIndex;

          return (
            <div key={step.key} className="flex items-stretch gap-3">
              {/* Vertical line + circle */}
              <div className="flex flex-col items-center">
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-all ${
                    isCompleted
                      ? 'bg-emerald-600 text-white'
                      : isCurrent
                      ? 'bg-primary-600 text-white ring-4 ring-primary-200/60 dark:ring-primary-900/50'
                      : 'bg-slate-100 dark:bg-slate-700 text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {isCompleted ? (
                    <CheckCircle size={14} />
                  ) : (
                    <step.icon size={14} />
                  )}
                </div>
                {/* Connector line */}
                {i < steps.length - 1 && (
                  <div
                    className={`w-0.5 flex-1 min-h-[16px] ${
                      isCompleted ? 'bg-emerald-300 dark:bg-emerald-700' : isCurrent ? 'bg-primary-200 dark:bg-primary-800' : 'bg-slate-100 dark:bg-slate-700'
                    }`}
                  />
                )}
              </div>
              {/* Label */}
              <div className={`pb-3 pt-1 ${i === steps.length - 1 ? 'pb-0' : ''}`}>
                <span
                  className={`text-xs font-medium ${
                    isCompleted
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : isCurrent
                      ? 'text-primary-700 dark:text-primary-400 font-semibold'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
