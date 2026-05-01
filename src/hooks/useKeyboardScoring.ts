import { useEffect, useRef } from 'react';

interface UseKeyboardScoringOptions {
  isOpen: boolean;
  activeSetIndex: number;
  setActiveSetIndex: (index: number) => void;
  incrementScore: (setIdx: number, side: 'pair1' | 'pair2', delta: number) => void;
  maxSets: number;
  onSave: () => void;
}

/**
 * Adds keyboard shortcuts to the scoring modal for fast desktop score entry.
 *
 * ← Arrow Left:  +1 point Team 1 (Shift = -1)
 * → Arrow Right: +1 point Team 2 (Shift = -1)
 * ↑ Arrow Up:    Previous set
 * ↓ Arrow Down:  Next set
 * Enter:         Save score
 */
export function useKeyboardScoring({
  isOpen,
  activeSetIndex,
  setActiveSetIndex,
  incrementScore,
  maxSets,
  onSave,
}: UseKeyboardScoringOptions) {
  // Use refs to always reference latest callbacks without re-attaching listener
  const onSaveRef = useRef(onSave);
  const incrementRef = useRef(incrementScore);
  const activeRef = useRef(activeSetIndex);
  const setActiveRef = useRef(setActiveSetIndex);
  const maxRef = useRef(maxSets);

  useEffect(() => {
    onSaveRef.current = onSave;
    incrementRef.current = incrementScore;
    activeRef.current = activeSetIndex;
    setActiveRef.current = setActiveSetIndex;
    maxRef.current = maxSets;
  }, [activeSetIndex, incrementScore, maxSets, onSave, setActiveSetIndex]);

  useEffect(() => {
    if (!isOpen) return;

    const handler = (e: KeyboardEvent) => {
      // Don't capture if user is typing in an input or textarea
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      switch (e.key) {
        case 'ArrowLeft':
          e.preventDefault();
          incrementRef.current(activeRef.current, 'pair1', e.shiftKey ? -1 : 1);
          break;
        case 'ArrowRight':
          e.preventDefault();
          incrementRef.current(activeRef.current, 'pair2', e.shiftKey ? -1 : 1);
          break;
        case 'ArrowUp':
          e.preventDefault();
          setActiveRef.current(Math.max(0, activeRef.current - 1));
          break;
        case 'ArrowDown':
          e.preventDefault();
          setActiveRef.current(Math.min(maxRef.current - 1, activeRef.current + 1));
          break;
        case 'Enter':
          // Only save if not focused on a button (buttons handle their own Enter)
          if (!(e.target instanceof HTMLButtonElement)) {
            e.preventDefault();
            onSaveRef.current();
          }
          break;
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen]);
}
