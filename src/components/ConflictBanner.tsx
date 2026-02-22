import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { formatMatchScoreLine } from '../utils/formatters';
import { ScoreConflict } from '../hooks/useConflictDetection';

interface ConflictBannerProps {
  conflicts: ScoreConflict[];
  onResolve: (matchId: string, useRemote: boolean) => void;
  onDismiss: (matchId: string) => void;
}

export function ConflictBanner({ conflicts, onResolve, onDismiss }: ConflictBannerProps) {
  const { getPair } = usePairStore();
  const { getMatch } = useMatchStore();

  if (conflicts.length === 0) return null;

  return (
    <div className="space-y-2 mb-4">
      {conflicts.map((conflict) => {
        const match = getMatch(conflict.matchId);
        const p1 = match ? getPair(match.pair1Id)?.teamName : '?';
        const p2 = match ? getPair(match.pair2Id)?.teamName : '?';

        return (
          <div
            key={conflict.matchId}
            className="bg-amber-50 dark:bg-amber-900/20 border-2 border-amber-300 dark:border-amber-700/60 rounded-xl p-4 animate-slideUp"
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="text-amber-600 dark:text-amber-400 font-bold text-sm">
                Score Conflict Detected
              </span>
              <span className="text-xs text-amber-500 dark:text-amber-500/70">
                {p1} vs {p2}
              </span>
            </div>
            <p className="text-xs text-amber-700 dark:text-amber-300 mb-3">
              Another device updated the score for this match while you were editing. Choose which version to keep:
            </p>
            <div className="grid grid-cols-2 gap-3 mb-3">
              <div className="bg-white dark:bg-slate-800 rounded-lg p-3 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-1 font-medium uppercase">Your Version</div>
                <div className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  {formatMatchScoreLine(conflict.localScore.sets)}
                </div>
              </div>
              <div className="bg-white dark:bg-slate-800 rounded-lg p-3 border border-primary-200 dark:border-primary-700">
                <div className="text-[10px] text-primary-600 dark:text-primary-400 mb-1 font-medium uppercase">Remote Version</div>
                <div className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  {formatMatchScoreLine(conflict.remoteScore.sets)}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => onResolve(conflict.matchId, false)}
                className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300 transition-colors"
              >
                Keep Mine
              </button>
              <button
                onClick={() => onResolve(conflict.matchId, true)}
                className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-primary-600 hover:bg-primary-700 text-white transition-colors"
              >
                Use Remote
              </button>
              <button
                onClick={() => onDismiss(conflict.matchId)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors"
              >
                Dismiss
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
