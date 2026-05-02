import { Modal } from './common/Modal';
import { Button } from './common/Button';
import { Plus, Minus } from 'lucide-react';
import { SetScore } from '../types';
import { formatSetLabel } from '../utils/formatters';

interface ScoringModalProps {
  isOpen: boolean;
  onClose: () => void;
  pair1Name: string;
  pair2Name: string;
  sets: SetScore[];
  setSets: (sets: SetScore[]) => void;
  hasKillGame: boolean;
  killGamePoints: number | undefined;
  configuredSetCount: number;
  showKillGame: boolean;
  activeSetIndex: number;
  setActiveSetIndex: (i: number) => void;
  incrementScore: (setIdx: number, side: 'pair1' | 'pair2', delta: number) => void;
  onSave: () => void;
  onSaveAndNext?: () => void;
  hasNextMatch?: boolean;
  scoreErrors: string[];
  conflictWarning?: string;
  saveDisabled?: boolean;
  swipeHandlers?: Record<string, unknown>;
}

export function ScoringModal({
  isOpen,
  onClose,
  pair1Name,
  pair2Name,
  sets,
  setSets,
  hasKillGame,
  killGamePoints,
  configuredSetCount,
  showKillGame,
  activeSetIndex,
  setActiveSetIndex,
  incrementScore,
  onSave,
  onSaveAndNext,
  hasNextMatch,
  scoreErrors,
  conflictWarning,
  saveDisabled = false,
  swipeHandlers,
}: ScoringModalProps) {
  const regularSetsToShow = hasKillGame ? 2 : configuredSetCount;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Enter Match Score" size="lg">
      <div {...(swipeHandlers ?? {})}>
        {/* Team names header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex-1 text-center">
            <div className="font-bold text-slate-900 dark:text-slate-100 text-lg">{pair1Name}</div>
          </div>
          <div className="px-4">
            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider bg-slate-100 dark:bg-slate-700 px-3 py-1 rounded-full">vs</span>
          </div>
          <div className="flex-1 text-center">
            <div className="font-bold text-slate-900 dark:text-slate-100 text-lg">{pair2Name}</div>
          </div>
        </div>

        {/* Set inputs */}
        <div className="space-y-3">
          {sets.map((set, i) => {
            const isKillGame = hasKillGame && i === 2;
            const shouldShow = i < regularSetsToShow || (isKillGame && showKillGame);
            if (!shouldShow) return null;
            const setLabel = formatSetLabel(i, killGamePoints);

            return (
              <div
                key={i}
                className={`flex items-center gap-3 sm:gap-4 rounded-xl p-3 transition-shadow ${
                  isKillGame
                    ? 'bg-gradient-to-r from-red-50 dark:from-red-900/30 to-orange-50 dark:to-orange-900/20 border-2 border-orange-300 dark:border-orange-700/60'
                    : i === activeSetIndex
                    ? 'bg-slate-50 dark:bg-slate-700/50 ring-2 ring-primary-300 dark:ring-primary-700'
                    : 'bg-slate-50 dark:bg-slate-700/50'
                }`}
                role="group"
                aria-label={`${setLabel} score row`}
              >
                <span
                  className={`text-sm font-semibold w-20 sm:w-24 shrink-0 ${
                    isKillGame ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {setLabel}
                </span>

                {/* Pair 1 score */}
                <button
                  type="button"
                  onClick={() => incrementScore(i, 'pair1', -1)}
                  aria-label={`Decrease ${pair1Name} ${setLabel} score`}
                  className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500 transition-colors shrink-0 active:scale-95"
                >
                  <Minus size={14} aria-hidden="true" />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  min="0"
                  max={isKillGame ? killGamePoints : 30}
                  value={set.pair1Points}
                  onFocus={() => setActiveSetIndex(i)}
                  onChange={(e) => {
                    const n = [...sets];
                    n[i] = { ...n[i], pair1Points: parseInt(e.target.value) || 0 };
                    setSets(n);
                  }}
                  aria-label={`${pair1Name} ${setLabel} points`}
                  className={`w-14 sm:w-16 px-2 py-2.5 border rounded-xl text-center text-base sm:text-lg font-bold outline-none transition-shadow ${
                    isKillGame
                      ? 'border-orange-300 dark:border-orange-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:focus:ring-orange-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => incrementScore(i, 'pair1', 1)}
                  aria-label={`Increase ${pair1Name} ${setLabel} score`}
                  className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors shrink-0 active:scale-95"
                >
                  <Plus size={14} aria-hidden="true" />
                </button>

                <span aria-hidden="true" className={`font-bold hidden sm:block ${isKillGame ? 'text-orange-300 dark:text-orange-600' : 'text-slate-300 dark:text-slate-600'}`}>—</span>

                {/* Pair 2 score */}
                <button
                  type="button"
                  onClick={() => incrementScore(i, 'pair2', -1)}
                  aria-label={`Decrease ${pair2Name} ${setLabel} score`}
                  className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500 transition-colors shrink-0 active:scale-95"
                >
                  <Minus size={14} aria-hidden="true" />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  min="0"
                  max={isKillGame ? killGamePoints : 30}
                  value={set.pair2Points}
                  onFocus={() => setActiveSetIndex(i)}
                  onChange={(e) => {
                    const n = [...sets];
                    n[i] = { ...n[i], pair2Points: parseInt(e.target.value) || 0 };
                    setSets(n);
                  }}
                  aria-label={`${pair2Name} ${setLabel} points`}
                  className={`w-14 sm:w-16 px-2 py-2.5 border rounded-xl text-center text-base sm:text-lg font-bold outline-none transition-shadow ${
                    isKillGame
                      ? 'border-orange-300 dark:border-orange-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:focus:ring-orange-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                      : 'border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => incrementScore(i, 'pair2', 1)}
                  aria-label={`Increase ${pair2Name} ${setLabel} score`}
                  className="w-10 h-10 sm:w-8 sm:h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors shrink-0 active:scale-95"
                >
                  <Plus size={14} aria-hidden="true" />
                </button>

                {isKillGame && (
                  <span className="text-xs text-orange-500 dark:text-orange-400 font-medium shrink-0">
                    First to {killGamePoints}
                  </span>
                )}
              </div>
            );
          })}

          {hasKillGame && !showKillGame && sets.length >= 2 && (
            <div className="text-center text-xs text-slate-400 dark:text-slate-500 py-2">
              🔥 Tiebreaker game appears when sets are tied 1-1
            </div>
          )}
        </div>

        {/* Mobile swipe hint / desktop keyboard hint */}
        {swipeHandlers ? (
          <>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-3 lg:hidden">
              Swipe right = +1 left team &middot; Swipe left = +1 right team
            </p>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-1 hidden lg:block">
              <span>⌨️ ← Team 1 +1 · → Team 2 +1 · ↑↓ Switch set · Enter Save · Shift+Arrow −1</span>
            </p>
          </>
        ) : (
          <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-3 hidden lg:block">
            ⌨️ ← Team 1 +1 · → Team 2 +1 · ↑↓ Switch set · Enter Save · Shift+Arrow −1
          </p>
        )}

        {/* Validation errors */}
        {scoreErrors.length > 0 && (
          <div
            className="mt-3 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800"
            role="alert"
            aria-live="polite"
          >
            {scoreErrors.map((err, i) => (
              <p key={i} className="text-sm text-red-700 dark:text-red-400">
                <span aria-hidden="true">⚠️ </span>{err}
              </p>
            ))}
          </div>
        )}

        {conflictWarning && (
          <div
            className="mt-3 p-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800"
            role="alert"
            aria-live="polite"
          >
            <p className="text-sm text-amber-800 dark:text-amber-300">
              <span aria-hidden="true">⚠️ </span>{conflictWarning}
            </p>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-col gap-3 mt-4 sm:flex-row">
          <Button onClick={onSave} size="lg" className="flex-1" disabled={saveDisabled}>Save Score</Button>
          {onSaveAndNext && hasNextMatch && (
            <Button onClick={onSaveAndNext} variant="secondary" size="lg" className="flex-1" disabled={saveDisabled}>
              Save & Next
            </Button>
          )}
          <Button variant="ghost" size="lg" onClick={onClose}>Cancel</Button>
        </div>
      </div>
    </Modal>
  );
}
