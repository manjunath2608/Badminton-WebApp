import { useEffect, useRef, useCallback, useState } from 'react';
import { useMatchStore } from '../stores/matchStore';
import { MatchScore } from '../types';

export interface ScoreConflict {
  matchId: string;
  localScore: MatchScore;
  remoteScore: MatchScore;
  timestamp: string;
}

/**
 * Detects when a match score is updated from a remote device while also being
 * edited locally. Shows a conflict warning; the remote version always stands (it is already in the
 * store from the sync). There is deliberately no "keep mine": the local snapshot is the score from when
 * the entry was opened, and writing it back bypassed the match commands (stale data, no revision check,
 * could leave a completed match without a winner). To change it, close the entry, reopen and re-enter.
 *
 * Key design: Only flags a conflict when:
 *  1. The match is marked as "being edited" (modal open, user hasn't saved yet)
 *  2. A REMOTE change arrives that differs from the last known score
 *
 * Local saves (the user's own edits) are tracked via `recentLocalSaves` so they
 * are NOT flagged as conflicts, even when Firebase echoes them back.
 */
export function useConflictDetection(tournamentId: string) {
  const [conflicts, setConflicts] = useState<ScoreConflict[]>([]);
  const localEdits = useRef<Set<string>>(new Set());
  const lastKnownScores = useRef<Record<string, string>>({});
  // Track match IDs that the user just saved locally — these should not trigger conflicts
  const recentLocalSaves = useRef<Set<string>>(new Set());

  const markEditing = useCallback((matchId: string) => {
    localEdits.current.add(matchId);
    // Snapshot current score as lastKnown so only truly external changes trigger conflicts
    const match = useMatchStore.getState().matches[matchId];
    if (match) {
      lastKnownScores.current[matchId] = JSON.stringify(match.score);
    }
    // Auto-clear after 60s in case user abandons edit
    setTimeout(() => localEdits.current.delete(matchId), 60000);
  }, []);

  const clearEditing = useCallback((matchId: string) => {
    localEdits.current.delete(matchId);
    // Mark as a recent local save so the Firebase echo-back doesn't trigger a conflict
    recentLocalSaves.current.add(matchId);
    // Update lastKnown to the score we just saved
    const match = useMatchStore.getState().matches[matchId];
    if (match) {
      lastKnownScores.current[matchId] = JSON.stringify(match.score);
    }
    // Clear the local save flag after 2s (enough time for Firebase round-trip)
    setTimeout(() => recentLocalSaves.current.delete(matchId), 2000);
  }, []);

  // Accepts the remote version (already in the store from the sync); never writes the local snapshot back.
  const resolveConflict = useCallback((matchId: string) => {
    setConflicts((prev) => prev.filter((c) => c.matchId !== matchId));
  }, []);

  const dismissConflict = useCallback((matchId: string) => {
    setConflicts((prev) => prev.filter((c) => c.matchId !== matchId));
  }, []);

  // Watch for score changes and detect conflicts
  useEffect(() => {
    const unsub = useMatchStore.subscribe((state, prevState) => {
      const matches = state.matches;
      const prevMatches = prevState.matches;

      Object.keys(matches).forEach((id) => {
        const current = matches[id];
        const prev = prevMatches[id];
        if (!current || !prev) return;
        if (current.tournamentId !== tournamentId) return;

        const currentHash = JSON.stringify(current.score);
        const prevHash = JSON.stringify(prev.score);

        if (currentHash !== prevHash) {
          // Skip if this is the user's own save echoing back from Firebase
          if (recentLocalSaves.current.has(id)) {
            lastKnownScores.current[id] = currentHash;
            return;
          }

          const lastKnown = lastKnownScores.current[id];

          // Only flag a conflict when:
          // - The user has the scoring modal open for this match (localEdits)
          // - We have a previous score snapshot (lastKnown)
          // - The incoming score differs from what we last knew
          if (localEdits.current.has(id) && lastKnown && currentHash !== lastKnown) {
            setConflicts((prev) => {
              const existing = prev.find((c) => c.matchId === id);
              if (existing) return prev;
              return [
                ...prev,
                {
                  matchId: id,
                  localScore: JSON.parse(lastKnown),
                  remoteScore: current.score,
                  timestamp: new Date().toISOString(),
                },
              ];
            });
          }
          lastKnownScores.current[id] = currentHash;
        }
      });
    });

    return unsub;
  }, [tournamentId]);

  return {
    conflicts,
    markEditing,
    clearEditing,
    resolveConflict,
    dismissConflict,
    hasConflicts: conflicts.length > 0,
  };
}
