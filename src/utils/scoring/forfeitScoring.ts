import { Match, TournamentSettings } from '../../types';
import { normalizeScoringSettings } from './badmintonRules';

function majoritySets(settings: TournamentSettings): number {
  const setCount = Math.max(1, settings.numberOfSets || 1);
  return Math.floor(setCount / 2) + 1;
}

/**
 * Derive the walkover score shape from the tournament's effective scoring
 * settings for the stage this match belongs to.
 */
export function getForfeitScoring(
  match: Match,
  settings: TournamentSettings
): { setsToWin: number; pointsPerSet: number } {
  const finalsBase = settings.knockoutSettings
    ? {
        ...settings,
        ...settings.knockoutSettings,
        // Don't let the group stage's cap / kill-game point leak into the knockout.
        deuceCap: settings.knockoutSettings.deuceCap,
        killGamePoints: settings.knockoutSettings.killGamePoints,
      }
    : settings;

  // Knockout round-robin (3-court finals) is always scored as a single set.
  if (match.stage === 'knockout_round_robin') {
    return { setsToWin: 1, pointsPerSet: finalsBase.pointsPerSet };
  }

  if (match.stage !== 'group') {
    const effective = normalizeScoringSettings({ ...finalsBase, allowMatchDraws: false });
    return { setsToWin: majoritySets(effective), pointsPerSet: effective.pointsPerSet };
  }

  const effective = normalizeScoringSettings(settings);
  return { setsToWin: majoritySets(effective), pointsPerSet: effective.pointsPerSet };
}
