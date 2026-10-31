import { useEffect, useRef } from 'react';
import { useMatchStore } from '../stores/matchStore';

export interface AutoStartedScoring {
  matchId: string;
  /** Revision of the match when the entry opened: the put-back is skipped if anything was saved since. */
  revision: string | null;
}

/**
 * Opening a score entry on a scheduled match starts it (so it shows Live). When the entry is left without any
 * result being saved by leaving the page or reloading/closing the tab, the close handler never runs and the match
 * would stay in progress with no score, holding its court and its teams for the rest of the event. This puts such a
 * match back to not started on unmount and on pagehide. It does nothing once progress or a result was saved
 * (the revision check) and it never reacts to the tab merely going to the background.
 *
 * `getPending` returns the auto-started match that is still open in the entry, or null.
 */
export function useUnstartAbandonedScoring(getPending: () => AutoStartedScoring | null) {
  const latest = useRef(getPending);
  useEffect(() => {
    latest.current = getPending;
  });

  useEffect(() => {
    const release = () => {
      const pending = latest.current();
      if (!pending) return;
      useMatchStore.getState().unstartMatch(pending.matchId, { expectedRevision: pending.revision });
    };
    // Registered before the sync layer's own pagehide flush (children's effects run first), so the put-back is sent.
    window.addEventListener('pagehide', release);
    return () => {
      window.removeEventListener('pagehide', release);
      release();
    };
  }, []);
}
