import { directoryTiers, type Member } from './club';
import { sessionInsights } from './sessionInsights';
import type { Sessions } from './schedule';
import type { PublicCancellations } from './cancellations';

/**
 * Fun attendance titles based on completed sessions in the last 3 months,
 * so the ladder stays current as people come and go.
 */
export const attendanceTiers = [
  { min: 16, title: 'Real Shuttle Smasher', badge: '💥' },
  { min: 12, title: 'Court Legend', badge: '👑' },
  { min: 8, title: 'Disciplined Shuttler', badge: '🎯' },
  { min: 5, title: 'Smash Enthusiast', badge: '🚀' },
  { min: 4, title: 'Regular', badge: '🏸' },
  { min: 2, title: 'Warming Up', badge: '🔥' },
  { min: 1, title: 'First Smash', badge: '🌱' },
] as const;

export function attendanceTier(count: number) {
  return attendanceTiers.find((tier) => count >= tier.min) ?? attendanceTiers.at(-1)!;
}

export function attendanceLadder(sessions: Sessions, now: number) {
  // Archived sessions are trashed; they never count in public stats.
  const visible = Object.fromEntries(
    Object.entries(sessions).filter(([, session]) => !session.archived),
  );
  const data = sessionInsights(visible, now, 3);
  const players = data.ranked.map((player) => ({
    name: player.name,
    sessions: player.games.length,
    tier: attendanceTier(player.games.length),
  }));
  return {
    players,
    sessionCount: data.sessions,
    first: data.first,
    last: data.last,
    groups: attendanceTiers
      .map((tier) => ({
        tier,
        players: players.filter((player) => player.tier.title === tier.title),
      }))
      .filter((group) => group.players.length > 0),
  };
}

/** Players grouped by skill tier, highest tier first, view-only. */
export function skillTierGroups(directory: (Member & { sessions: number })[]) {
  const ordered = [
    ...directoryTiers.filter((tier) => tier.code).reverse(),
    ...directoryTiers.filter((tier) => !tier.code),
  ];
  return ordered
    .map((tier) => ({
      tier,
      players: directory
        .filter((player) => player.tier === tier.code)
        .sort((a, b) => a.name.localeCompare(b.name, 'sv')),
    }))
    .filter((group) => group.players.length > 0);
}

export function cancellationLeaderboard(cancellations: PublicCancellations | null) {
  return Object.values(cancellations ?? {})
    .filter((row) => row.player > 0)
    .sort(
      (a, b) =>
        b.player - a.player || b.late - a.late || a.name.localeCompare(b.name, 'sv'),
    );
}
