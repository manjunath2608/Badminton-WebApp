import { useEffect, useRef } from 'react';
import { useMatchStore } from '../stores/matchStore';
import { useNotificationStore } from '../stores/notificationStore';
import { usePairStore } from '../stores/pairStore';
import { Match } from '../types';

/**
 * Auto-triggers notifications when match states change.
 * Detects:
 *  - Match started (scheduled/in_progress transition)
 *  - Match completed (any → completed/forfeit transition)
 * Filters by followed teams for spectator views.
 */
export function useMatchNotifications(tournamentId: string) {
  const prevMatches = useRef<Record<string, Match>>({});
  const { matches } = useMatchStore();
  const { addNotification, getFollowedTeams } = useNotificationStore();
  const { getPair } = usePairStore();

  useEffect(() => {
    // Build current match map for this tournament
    const currentMatches: Record<string, Match> = {};
    Object.values(matches).forEach((m) => {
      if (m.tournamentId === tournamentId) {
        currentMatches[m.id] = m;
      }
    });

    const followed = getFollowedTeams(tournamentId);
    const hasFollowed = followed.length > 0;

    // Compare with previous state
    Object.values(currentMatches).forEach((m) => {
      const prev = prevMatches.current[m.id];
      if (!prev) return; // New match — skip (initial load)

      const p1Name = getPair(m.pair1Id)?.teamName || 'Team';
      const p2Name = getPair(m.pair2Id)?.teamName || 'Team';
      const involvesFollowed = !hasFollowed ||
        followed.includes(m.pair1Id) || followed.includes(m.pair2Id);

      // Match started
      if (prev.status === 'scheduled' && m.status === 'in_progress') {
        if (involvesFollowed) {
          addNotification({
            tournamentId,
            type: 'match_starting',
            title: '🏸 Match Starting!',
            message: `${p1Name} vs ${p2Name}`,
          });
        }
      }

      // Match completed
      if (prev.status !== 'completed' && prev.status !== 'forfeit' &&
          (m.status === 'completed' || m.status === 'forfeit')) {
        if (involvesFollowed) {
          const winner = m.score.winnerId;
          const winnerName = winner === m.pair1Id ? p1Name : winner === m.pair2Id ? p2Name : 'TBD';
          addNotification({
            tournamentId,
            type: 'match_complete',
            title: '✅ Match Complete',
            message: `${winnerName} wins! ${p1Name} vs ${p2Name}`,
          });
        }
      }
    });

    // Update ref
    prevMatches.current = currentMatches;
  }, [matches, tournamentId, addNotification, getFollowedTeams, getPair]);
}
