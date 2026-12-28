import { useCallback, useEffect, useState } from 'react';
import { Modal } from './common/Modal';
import { Button } from './common/Button';
import { AlertTriangle, Minus, Plus, Undo2 } from 'lucide-react';
import { SetScore } from '../types';
import { formatSetLabel } from '../utils/formatters';
import { useWakeLock } from '../hooks/useWakeLock';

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
  /** Saves the sets played so far and keeps the match live (no result, no stats). */
  onSaveProgress?: () => void;
  /** Match was started by mistake: puts it back to not started (the page asks for confirmation). */
  onPutBack?: () => void;
  hasNextMatch?: boolean;
  scoreErrors: string[];
  conflictWarning?: string;
  saveDisabled?: boolean;
  swipeHandlers?: Record<string, unknown>;
}

// Courtside tap zones: 56px tall buttons (64px from sm up) so a thumb
// between rallies lands on +/− without looking. The grid columns below
// match these widths.
const scoreButtonBase =
  'flex h-14 w-14 shrink-0 items-center justify-center rounded-full border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 active:translate-y-px sm:h-16 sm:w-16 dark:focus-visible:ring-offset-slate-900';

const scoreInputBase =
  'h-14 w-full min-w-0 rounded-xl border bg-white px-2 text-center text-2xl font-black tabular-nums text-slate-950 shadow-inner shadow-slate-900/5 outline-none transition-all duration-150 sm:h-16 sm:text-3xl dark:bg-slate-950/70 dark:text-slate-100';

function getScoreButtonClass(kind: 'increase' | 'decrease', isKillGame: boolean) {
  if (kind === 'increase') {
    return `${scoreButtonBase} ${
      isKillGame
        ? 'border-orange-500 bg-orange-500 text-white shadow-sm shadow-orange-900/10 hover:bg-orange-600 focus-visible:ring-orange-500'
        : 'border-primary-600 bg-primary-600 text-white shadow-sm shadow-primary-900/10 hover:bg-primary-700 focus-visible:ring-primary-500'
    }`;
  }

  return `${scoreButtonBase} ${
    isKillGame
      ? 'border-orange-200 bg-white text-orange-700 shadow-sm hover:border-orange-300 hover:bg-orange-50 focus-visible:ring-orange-500 dark:border-orange-800/70 dark:bg-slate-900 dark:text-orange-300 dark:hover:border-orange-700 dark:hover:bg-orange-950/30'
      : 'border-slate-200 bg-white text-slate-700 shadow-sm hover:border-slate-300 hover:bg-slate-50 focus-visible:ring-primary-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-500 dark:hover:bg-slate-700'
  }`;
}

function getScoreInputClass(isKillGame: boolean) {
  return `${scoreInputBase} ${
    isKillGame
      ? 'border-orange-300 hover:border-orange-400 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:border-orange-700 dark:focus:ring-orange-900/40'
      : 'border-slate-200 hover:border-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-slate-600 dark:hover:border-slate-500 dark:focus:ring-primary-900/40'
  }`;
}

function getSetRowClass(isKillGame: boolean, isActive: boolean) {
  const base = 'rounded-2xl border p-3 transition-all duration-150 sm:p-4';

  if (isKillGame) {
    return `${base} ${
      isActive
        ? 'border-orange-400 bg-orange-50/90 shadow-sm ring-2 ring-orange-200 dark:border-orange-500/80 dark:bg-orange-950/30 dark:ring-orange-900/50'
        : 'border-orange-200 bg-orange-50/70 dark:border-orange-800/70 dark:bg-orange-950/20'
    }`;
  }

  return `${base} ${
    isActive
      ? 'border-primary-400 bg-primary-50/80 shadow-sm ring-2 ring-primary-200 dark:border-primary-500/80 dark:bg-primary-950/30 dark:ring-primary-900/50'
      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900/70 dark:hover:border-slate-600 dark:hover:bg-slate-800/70'
  }`;
}

function getScorePanelClass(isKillGame: boolean) {
  return `rounded-xl border p-2.5 transition-colors duration-150 ${
    isKillGame
      ? 'border-orange-200 bg-white/85 dark:border-orange-800/60 dark:bg-slate-950/50'
      : 'border-slate-200 bg-white/90 dark:border-slate-700 dark:bg-slate-950/50'
  }`;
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
  onSaveProgress,
  onPutBack,
  hasNextMatch,
  scoreErrors,
  conflictWarning,
  saveDisabled = false,
  swipeHandlers,
}: ScoringModalProps) {
  const regularSetsToShow = hasKillGame ? 2 : configuredSetCount;
  // Courtside: keep the screen awake while scoring.
  useWakeLock(isOpen);

  // Undo last point: snapshot the sets (and active set) before every change
  // while the modal is open, whatever caused it — +/− taps, swipe, keyboard
  // or typing. Restoring a snapshot also un-completes a set the last point
  // finished and returns to that set. History resets when the modal opens
  // or the match changes (Save & Next), so undo never crosses matches.
  type Snapshot = { sets: SetScore[]; activeSetIndex: number };
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [prev, setPrev] = useState<{ sets: SetScore[]; activeSetIndex: number; matchKey: string } | null>(null);
  const [undoTarget, setUndoTarget] = useState<string | null>(null);
  const matchKey = `${pair1Name} vs ${pair2Name}`;

  // Adjusting state during render when props change (React docs pattern):
  // record the previous sets before accepting the new ones.
  if (!isOpen) {
    if (prev !== null) setPrev(null);
    if (history.length) setHistory([]);
  } else if (!prev || prev.matchKey !== matchKey) {
    setPrev({ sets, activeSetIndex, matchKey });
    if (history.length) setHistory([]);
  } else if (JSON.stringify(prev.sets) !== JSON.stringify(sets) || prev.activeSetIndex !== activeSetIndex) {
    if (JSON.stringify(prev.sets) !== JSON.stringify(sets) && JSON.stringify(sets) !== undoTarget) {
      setHistory((h) => [...h.slice(-49), { sets: prev.sets, activeSetIndex: prev.activeSetIndex }]);
    }
    if (undoTarget !== null) setUndoTarget(null);
    setPrev({ sets, activeSetIndex, matchKey });
  }

  const undoLastPoint = useCallback(() => {
    setHistory((h) => {
      const last = h[h.length - 1];
      if (!last) return h;
      setUndoTarget(JSON.stringify(last.sets));
      setSets(last.sets);
      setActiveSetIndex(last.activeSetIndex);
      return h.slice(0, -1);
    });
  }, [setSets, setActiveSetIndex]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undoLastPoint();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, undoLastPoint]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Enter Match Score"
      size="lg"
      footer={(
        <div className="space-y-2 sm:space-y-3">
          <Button
            onClick={undoLastPoint}
            variant="secondary"
            size="lg"
            className="w-full"
            disabled={history.length === 0}
            data-testid="undo-last-point"
            aria-label="Undo last point"
          >
            <Undo2 size={18} aria-hidden="true" className="mr-2" />
            Undo last point
          </Button>
          {onSaveProgress && (
            <Button
              onClick={onSaveProgress}
              variant="secondary"
              size="lg"
              className="w-full"
              disabled={saveDisabled}
              data-testid="save-progress"
            >
              Save progress (play next set later)
            </Button>
          )}
          <div className="flex gap-2 sm:gap-3">
            <Button onClick={onSave} size="lg" className="min-w-0 flex-1" disabled={saveDisabled}>Save Score</Button>
            {onSaveAndNext && hasNextMatch && (
              <Button onClick={onSaveAndNext} variant="secondary" size="lg" className="min-w-0 flex-1" disabled={saveDisabled}>
                Save & Next
              </Button>
            )}
            {/* On phones the sticky header close button is the Cancel; keep the text button from sm up. */}
            <Button variant="ghost" size="lg" onClick={onClose} className="max-sm:hidden">Cancel</Button>
          </div>
          {onPutBack && (
            <Button
              onClick={onPutBack}
              variant="ghost"
              size="md"
              className="w-full text-slate-500"
              data-testid="put-back-match"
            >
              Not started — put back
            </Button>
          )}
        </div>
      )}
    >
      <div {...(swipeHandlers ?? {})}>
        {/* Team names header */}
        <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-50/80 p-2 dark:border-slate-700 dark:bg-slate-800/40">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-stretch gap-1.5 sm:gap-2">
            <div className="min-w-0 rounded-xl border border-white bg-white p-2 text-center shadow-sm sm:p-3 shadow-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary-600 dark:text-primary-300">
                Team 1
              </span>
              <div title={pair1Name} className="mt-1 line-clamp-2 break-words text-sm font-black leading-tight text-slate-950 sm:text-xl dark:text-slate-100">
                {pair1Name}
              </div>
            </div>
            <div className="flex items-center">
              <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                vs
              </span>
            </div>
            <div className="min-w-0 rounded-xl border border-white bg-white p-2 text-center shadow-sm sm:p-3 shadow-slate-900/5 dark:border-slate-700 dark:bg-slate-900">
              <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary-600 dark:text-primary-300">
                Team 2
              </span>
              <div title={pair2Name} className="mt-1 line-clamp-2 break-words text-sm font-black leading-tight text-slate-950 sm:text-xl dark:text-slate-100">
                {pair2Name}
              </div>
            </div>
          </div>
        </div>

        {/* Set inputs */}
        <div className="space-y-3">
          {sets.map((set, i) => {
            const isKillGame = hasKillGame && i === 2;
            const shouldShow = i < regularSetsToShow || (isKillGame && showKillGame);
            if (!shouldShow) return null;
            const setLabel = formatSetLabel(i, isKillGame ? killGamePoints : undefined);
            const isActive = i === activeSetIndex;

            return (
              <div
                key={i}
                className={getSetRowClass(isKillGame, isActive)}
                role="group"
                aria-label={`${setLabel} score row`}
                aria-current={isActive ? 'true' : undefined}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`text-sm font-black uppercase tracking-wide ${
                      isKillGame ? 'text-orange-700 dark:text-orange-300' : 'text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {setLabel}
                  </span>
                  <div className="flex items-center gap-2">
                    {isActive && (
                      <span className="rounded-full bg-primary-600 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm dark:bg-primary-500">
                        Active set
                      </span>
                    )}
                    {isKillGame && killGamePoints && (
                      <span className="rounded-full border border-orange-200 bg-white/80 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-orange-700 dark:border-orange-800 dark:bg-orange-950/40 dark:text-orange-300">
                        First to {killGamePoints}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {/* Pair 1 score */}
                  <div className={getScorePanelClass(isKillGame)}>
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                      Team 1
                    </div>
                    <div className="grid grid-cols-[3.5rem_minmax(3.5rem,1fr)_3.5rem] sm:grid-cols-[4rem_minmax(4.5rem,1fr)_4rem] items-center gap-2">
                      <button
                        type="button"
                        onFocus={() => setActiveSetIndex(i)}
                        onClick={() => incrementScore(i, 'pair1', -1)}
                        aria-label={`Decrease ${pair1Name} ${setLabel} score`}
                        className={getScoreButtonClass('decrease', isKillGame)}
                      >
                        <Minus size={22} aria-hidden="true" />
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
                        className={getScoreInputClass(isKillGame)}
                      />
                      <button
                        type="button"
                        onFocus={() => setActiveSetIndex(i)}
                        onClick={() => incrementScore(i, 'pair1', 1)}
                        aria-label={`Increase ${pair1Name} ${setLabel} score`}
                        className={getScoreButtonClass('increase', isKillGame)}
                      >
                        <Plus size={22} aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* Pair 2 score */}
                  <div className={getScorePanelClass(isKillGame)}>
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                      Team 2
                    </div>
                    <div className="grid grid-cols-[3.5rem_minmax(3.5rem,1fr)_3.5rem] sm:grid-cols-[4rem_minmax(4.5rem,1fr)_4rem] items-center gap-2">
                      <button
                        type="button"
                        onFocus={() => setActiveSetIndex(i)}
                        onClick={() => incrementScore(i, 'pair2', -1)}
                        aria-label={`Decrease ${pair2Name} ${setLabel} score`}
                        className={getScoreButtonClass('decrease', isKillGame)}
                      >
                        <Minus size={22} aria-hidden="true" />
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
                        className={getScoreInputClass(isKillGame)}
                      />
                      <button
                        type="button"
                        onFocus={() => setActiveSetIndex(i)}
                        onClick={() => incrementScore(i, 'pair2', 1)}
                        aria-label={`Increase ${pair2Name} ${setLabel} score`}
                        className={getScoreButtonClass('increase', isKillGame)}
                      >
                        <Plus size={22} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}

          {hasKillGame && !showKillGame && sets.length >= 2 && (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-3 py-2 text-center text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-400">
              Tiebreaker game appears when sets are tied 1-1
            </div>
          )}
        </div>

        {/* Mobile swipe hint / desktop keyboard hint */}
        {swipeHandlers ? (
          <>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center mt-3 lg:hidden">
              Swipe right = +1 left team &middot; Swipe left = +1 right team
            </p>
            <p className="text-[11px] text-slate-500 text-center mt-1 hidden lg:block">
              <span>Keys: ← Team 1 +1 · → Team 2 +1 · ↑↓ Switch set · Enter Save · Shift+Arrow −1</span>
            </p>
          </>
        ) : (
          <p className="text-[11px] text-slate-500 text-center mt-3 hidden lg:block">
            Keys: ← Team 1 +1 · → Team 2 +1 · ↑↓ Switch set · Enter Save · Shift+Arrow −1
          </p>
        )}

        {/* Validation errors */}
        {scoreErrors.length > 0 && (
          <div
            className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-3.5 shadow-sm shadow-red-900/5 dark:border-red-800/80 dark:bg-red-950/25"
            role="alert"
            aria-live="polite"
          >
            <div className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300">
                <AlertTriangle size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-red-800 dark:text-red-200">Score needs attention</p>
                <div className="mt-1.5 space-y-1">
                  {scoreErrors.map((err, i) => (
                    <p key={i} className="text-sm leading-5 text-red-700 dark:text-red-300">
                      {err}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {conflictWarning && (
          <div
            className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 shadow-sm shadow-amber-900/5 dark:border-amber-800/80 dark:bg-amber-950/25"
            role="alert"
            aria-live="polite"
          >
            <div className="flex gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
                <AlertTriangle size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-amber-900 dark:text-amber-200">Score changed elsewhere</p>
                <p className="mt-1.5 text-sm leading-5 text-amber-800 dark:text-amber-300">{conflictWarning}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
