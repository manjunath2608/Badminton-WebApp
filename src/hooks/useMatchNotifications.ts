import { useEffect, useRef } from 'react';
import { useMatchStore } from '../stores/matchStore';
import { useNotificationStore } from '../stores/notificationStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { getPlateLabel } from '../utils/plateBracket';
import { Match, MatchStage } from '../types';

/** Format a match stage into a human-readable label */
function formatStage(stage: MatchStage, groupName?: string): string {
  if (stage === 'group' && groupName) return `Group ${groupName}`;
  const map: Record<string, string> = {
    group: 'Group Stage',
    round_of_64: 'Round of 64',
    round_of_32: 'Round of 32',
    round_of_16: 'Round of 16',
    quarterfinal: 'Quarterfinal',
    semifinal: 'Semifinal',
    final: 'Final',
    third_place: '3rd Place',
    knockout_round_robin: 'Knockout RR',
  };
  return map[stage] || stage;
}

/**
 * Auto-triggers notifications when match states change.
 * Detects:
 *  - Match started (scheduled/in_progress transition)
 *  - Match completed (any → completed/forfeit transition)
 * Filters by followed teams for spectator views.
 */
export interface MatchNotificationOptions {
  /** Spectators: alert only for teams the viewer follows (following nobody means no alerts). */
  followedOnly?: boolean;
  /** False before the event starts: test starts and mis-taps never alert anyone. */
  enabled?: boolean;
}

export function useMatchNotifications(tournamentId: string | string[], { followedOnly = false, enabled = true }: MatchNotificationOptions = {}) {
  const prevMatches = useRef<Record<string, Match>>({});
  const { matches } = useMatchStore();
  const { addNotification, getFollowedTeams } = useNotificationStore();
  const { getPair } = usePairStore();
  const { getGroup } = useGroupStore();

  useEffect(() => {
    const tournamentIds = Array.isArray(tournamentId) ? tournamentId : [tournamentId];
    const tournamentIdSet = new Set(tournamentIds.filter(Boolean));
    const notificationTournamentId = tournamentIds[0] || '';

    // Build current match map for this tournament
    const currentMatches: Record<string, Match> = {};
    Object.values(matches).forEach((m) => {
      if (tournamentIdSet.has(m.tournamentId)) {
        currentMatches[m.id] = m;
      }
    });

    const followed = getFollowedTeams(notificationTournamentId);
    const hasFollowed = followed.length > 0;

    // Compare with previous state
    Object.values(currentMatches).forEach((m) => {
      const prev = prevMatches.current[m.id];
      if (!prev) return; // New match — skip (initial load)
      if (!enabled) return;

      const p1Name = getPair(m.pair1Id)?.teamName || 'Team';
      const p2Name = getPair(m.pair2Id)?.teamName || 'Team';
      const involvesFollowed = (!followedOnly && !hasFollowed) ||
        followed.includes(m.pair1Id) || followed.includes(m.pair2Id);

      // Resolve stage context (e.g. "Group A", "Semifinal")
      const groupName = m.groupId ? getGroup(m.groupId)?.name : undefined;
      const baseStageLabel = formatStage(m.stage, groupName);
      const stageLabel = m.bracket === 'plate'
        ? `${getPlateLabel(useTournamentStore.getState().tournaments[m.tournamentId])} ${baseStageLabel}`
        : baseStageLabel;

      // Match started
      if (prev.status === 'scheduled' && m.status === 'in_progress') {
        if (involvesFollowed) {
          addNotification({
            tournamentId: notificationTournamentId,
            type: 'match_starting',
            title: '🏸 Match Starting!',
            message: `${stageLabel} — ${p1Name} vs ${p2Name}`,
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
            tournamentId: notificationTournamentId,
            type: 'match_complete',
            title: '✅ Match Complete',
            message: `${stageLabel} — ${p1Name} vs ${p2Name} — ${winnerName} won`,
          });
        }
      }
    });

    // Update ref
    prevMatches.current = currentMatches;
  }, [matches, tournamentId, followedOnly, enabled, addNotification, getFollowedTeams, getPair, getGroup]);
}
