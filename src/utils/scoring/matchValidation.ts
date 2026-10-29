import { SetScore, TournamentSettings } from '../../types';
import { validateSetScore, isKillGameSet, normalizeScoringSettings, calculateMatchScore } from './badmintonRules';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

/**
 * Validate all sets in a match before saving.
 * Checks each set individually against the tournament's scoring rules.
 * Sets after the one that decides the match (e.g. a stray set-3 score after a
 * 2-0) are not validated: calculateMatchScore ignores them and never saves them.
 */
export function validateMatchSets(
  sets: SetScore[],
  rawSettings: TournamentSettings
): ValidationResult {
  const settings = normalizeScoringSettings(rawSettings);
  const errors: string[] = [];
  const configuredSetCount = Math.max(1, settings.numberOfSets || 1);
  const hasKillGame = configuredSetCount === 3 && !!settings.killGamePoints && settings.killGamePoints > 0;

  // Check if at least one set has points entered
  const hasAnyScore = sets.some(s => s.pair1Points > 0 || s.pair2Points > 0);
  if (!hasAnyScore) {
    errors.push('Enter scores for at least one set');
    return { valid: false, errors };
  }

  // Validate each set up to (and including) the one that decides the match
  const setsToValidate = Math.min(hasKillGame ? 3 : configuredSetCount, decidingSetCount(sets, settings));
  for (let i = 0; i < Math.min(setsToValidate, sets.length); i++) {
    const set = sets[i];
    if (!set) continue;

    // Skip kill game set if it's not active (sets not tied 1-1)
    if (isKillGameSet(i, settings)) {
      // Only validate if both regular sets have scores and are split
      let s1Won = 0, s2Won = 0;
      for (let j = 0; j < 2; j++) {
        if (sets[j]?.pair1Points > sets[j]?.pair2Points) s1Won++;
        else if (sets[j]?.pair2Points > sets[j]?.pair1Points) s2Won++;
      }
      if (s1Won !== 1 || s2Won !== 1) continue;
    }

    // Skip empty sets
    if (set.pair1Points === 0 && set.pair2Points === 0) continue;

    const result = validateSetScore(set.pair1Points, set.pair2Points, settings, i);
    if (!result.valid && result.error) {
      const label = isKillGameSet(i, settings)
        ? 'Kill Game'
        : `Set ${i + 1}`;
      errors.push(`${label}: ${result.error}`);
    }

    // Check for tied scores (can't have a winner)
    if (set.pair1Points === set.pair2Points && set.pair1Points > 0) {
      const label = isKillGameSet(i, settings) ? 'Kill Game' : `Set ${i + 1}`;
      errors.push(`${label}: Scores cannot be tied`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Number of leading sets that count towards the result: the shortest prefix that
 * already completes the match (same engine as the saved score), else all sets.
 */
function decidingSetCount(sets: SetScore[], settings: TournamentSettings): number {
  for (let count = 1; count < sets.length; count++) {
    if (calculateMatchScore(sets.slice(0, count), 'pair1', 'pair2', settings).isComplete) return count;
  }
  return sets.length;
}
