import { TournamentStatus } from '../types';
import { Settings, Users, Grid3X3, Trophy, CheckCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { getStageStepTarget } from '../navigation/routes';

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

/**
 * Compact horizontal stage stepper for the desktop sidebar: five 44px targets with connectors, each named by
 * `aria-label` and `title` (the sidebar's status Badge names the current stage).
 */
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

  return (
    <div className="px-4 py-2">
      <ol className="flex items-center" aria-label="Tournament stages">
        {steps.map((step, i) => {
          const isCompleted = i < currentIndex;
          const isCurrent = i === currentIndex;
          const lockedReason = lockedSteps[step.key];
          const isReachable = (step.key !== 'setup' || canEditSettings) && !lockedReason;
          const Icon = isCompleted ? CheckCircle : step.icon;
          const title = isReachable ? `Go to ${step.label}` : lockedReason || step.label;

          return (
            <li key={step.key} className="flex flex-1 items-center last:flex-none">
              <button
                type="button"
                disabled={!isReachable}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={step.label}
                title={title}
                onClick={() => navigate(getStageStepTarget(step, tournamentId, parentTournamentId, categoryId))}
                className={`group flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 ${
                  isReachable ? 'cursor-pointer' : 'cursor-not-allowed'
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full transition-all ${
                    isCompleted
                      ? 'bg-emerald-100 text-emerald-700'
                      : isCurrent
                      ? 'bg-primary-600 text-white ring-4 ring-primary-100'
                      : lockedReason
                      ? 'bg-slate-50 text-slate-300 ring-1 ring-slate-200'
                      : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200'
                  }`}
                >
                  <Icon size={14} aria-hidden="true" />
                </span>
              </button>
              {i < steps.length - 1 && (
                <span aria-hidden="true" className={`h-0.5 min-w-1 flex-1 rounded-full ${isCompleted ? 'bg-emerald-300' : 'bg-slate-200'}`} />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
