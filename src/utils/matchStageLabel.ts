import type { Match, Tournament } from '../types';
import { formatStageName } from './formatters';
import { getPlateLabel, isPlateMatch } from './plateBracket';

/**
 * Single source of truth for how a match's round is shown to people.
 * Main matches keep the normal stage name ("Semi-Final"); Plate matches are prefixed with the
 * bracket label ("Plate Semi-Final", "Silver 3rd Place").
 */
export function getMatchStageLabel(
  match: Pick<Match, 'stage' | 'bracket'>,
  tournament?: Pick<Tournament, 'settings'> | null
): string {
  const stage = formatStageName(match.stage);
  if (!isPlateMatch(match)) return stage;
  return `${getPlateLabel(tournament)} ${stage}`;
}

/** Title for a bracket section: "Main bracket" or the plate label. */
export function getBracketTitle(kind: 'main' | 'plate', tournament?: Pick<Tournament, 'settings'> | null): string {
  return kind === 'plate' ? getPlateLabel(tournament) : 'Main bracket';
}
