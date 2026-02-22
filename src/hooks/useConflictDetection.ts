import { useEffect, useRef, useCallback, useState } from 'react';
import { useMatchStore } from '../stores/matchStore';
import { Match, MatchScore } from '../types';

export interface ScoreConflict {
  matchId: string;
  localScore: MatchScore;
  remoteScore: MatchScore;
  timestamp: string;
}

/**
 * Detects when a match score is updated from a remote device while also being
 * edited locally. Shows a conflict warning so the user can choose which version to keep.
 */
export function useConflictDetection(tournamentId: string) {
  const [conflicts, setConflicts] = useState<ScoreConflict[]>([]);
  const localEdits = useRef<Set<string>>(new Set());
  const lastKnownScores = useRef<Record<string, string>>({});

  const markEditing = useCallback((matchId: string) => {
    localEdits.current.add(matchId);
    // Auto-clear after 60s in case user abandons edit
    setTimeout(() => localEdits.current.delete(matchId), 60000);
  }, []);

  const clearEditing = useCallback((matchId: string) => {
    localEdits.current.delete(matchId);
  }, []);

  const resolveConflict = useCallback((matchId: string, useRemote: boolean) => {
    setConflicts((prev) => prev.filter((c) => c.matchId !== matchId));
    if (useRemote) {
      // Remote version already in store from Firebase sync
      return;
    }
    // Keep local — re-apply our local score
    const conflict = conflicts.find((c) => c.matchId === matchId);
    if (conflict) {
      useMatchStore.getState().updateMatchScore(matchId, conflict.localScore);
    }
  }, [conflicts]);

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
        const lastKnown = lastKnownScores.current[id];

        if (currentHash !== prevHash) {
          if (localEdits.current.has(id) && lastKnown && currentHash !== lastKnown) {
            // Score changed remotely while user is editing locally
            setConflicts((prev) => {
              const existing = prev.find((c) => c.matchId === id);
              if (existing) return prev;
              return [
                ...prev,
                {
                  matchId: id,
                  localScore: prev.find((c) => c.matchId === id)?.localScore || JSON.parse(lastKnown),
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
