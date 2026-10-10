import type { TournamentStatus } from '../types';

/**
 * Which layout the public spectator page uses.
 *  - 'registration': before any match exists (setup / registration, or a tournament that has not
 *    generated its draw yet). Shows the event landing: key facts, categories, teams, how to join.
 *  - 'event': matches exist or the tournament is finished. Shows the live event hub.
 */
export type SpectatorPhase = 'registration' | 'event';

export function getSpectatorPhase(status: TournamentStatus, matchCount: number): SpectatorPhase {
  if (matchCount > 0) return 'event';
  if (status === 'completed') return 'event';
  return 'registration';
}
