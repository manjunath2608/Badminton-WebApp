import { TournamentStatus } from '../types';
import { Settings, Users, Grid3X3, Trophy, CheckCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const steps = [
  { key: 'setup' as TournamentStatus, label: 'Setup', icon: Settings, route: 'setup' },
  { key: 'registration' as TournamentStatus, label: 'Teams', icon: Users, route: 'registration' },
  { key: 'group_stage' as TournamentStatus, label: 'Group Stage', icon: Grid3X3, route: 'groups' },
  { key: 'knockout' as TournamentStatus, label: 'Knockout', icon: Trophy, route: 'knockout' },
  { key: 'completed' as TournamentStatus, label: 'Completed', icon: CheckCircle, route: 'dashboard' },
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
  tournamentId: string;
  parentTournamentId?: string;
  categoryId?: string;
  canEditSettings?: boolean;
  lockedSteps?: Partial<Record<TournamentStatus, string>>;
}

export function TournamentStepper({
  status,
  tournamentId,
  parentTournamentId,
  categoryId,
  canEditSettings = false,
  lockedSteps = {},
}: TournamentStepperProps) {
  const navigate = useNavigate();
  const currentIndex = statusOrder[status];
  const parentAwareTournamentId = parentTournamentId || tournamentId;

  const getStepTarget = (step: typeof steps[number]) => {
    if (step.key === 'setup') {
      return `/tournament/${parentAwareTournamentId}/setup`;
    }

    if (step.key === 'registration') {
      const categoryQuery = parentTournamentId && categoryId ? `?category=${categoryId}` : '';
      return `/tournament/${parentAwareTournamentId}/registration${categoryQuery}`;
    }

    return `/tournament/${tournamentId}/${step.route}`;
  };

  return (
    <div className="px-5 py-3">
      <div className="space-y-0">
        {steps.map((step, i) => {
          const isCompleted = i < currentIndex;
          const isCurrent = i === currentIndex;
          const lockedReason = lockedSteps[step.key];
          const isReachable = (step.key !== 'setup' || canEditSettings) && !lockedReason;
          const Icon = isCompleted ? CheckCircle : step.icon;

          return (
            <div key={step.key} className="flex items-stretch">
              <button
                type="button"
                disabled={!isReachable}
                aria-current={isCurrent ? 'step' : undefined}
                title={isReachable ? `Go to ${step.label}` : lockedReason || step.label}
                onClick={() => navigate(getStepTarget(step))}
                className={`group flex min-w-0 flex-1 items-stretch gap-3 rounded-2xl text-left transition-all ${
                  isReachable
                    ? 'cursor-pointer hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-300 dark:hover:bg-slate-800/60 dark:focus-visible:ring-primary-700'
                    : 'cursor-not-allowed'
                }`}
              >
                {/* Vertical line + circle */}
                <div className="flex flex-col items-center">
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-all shadow-sm ${
                      isCompleted
                        ? 'icon-glass-success'
                        : isCurrent
                        ? 'icon-glass ring-4 ring-primary-200/60 dark:ring-primary-900/50'
                        : lockedReason
                        ? 'bg-slate-50 text-slate-300 ring-1 ring-slate-200 dark:bg-slate-800/45 dark:text-slate-600 dark:ring-slate-700/70'
                        : 'icon-glass-muted text-slate-500 dark:text-slate-300'
                    }`}
                  >
                    <Icon size={14} />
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
                <div className={`min-w-0 pb-3 pt-1 ${i === steps.length - 1 ? 'pb-0' : ''}`}>
                  <span
                    className={`text-xs font-medium transition-colors ${
                      isCompleted
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : isCurrent
                        ? 'text-primary-700 dark:text-primary-400 font-semibold'
                        : lockedReason
                        ? 'text-slate-300 dark:text-slate-600'
                        : 'text-slate-400 dark:text-slate-500'
                    } ${isReachable ? 'group-hover:text-slate-900 dark:group-hover:text-slate-100' : ''}`}
                  >
                    {step.label}
                  </span>
                </div>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
