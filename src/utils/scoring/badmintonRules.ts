import { SetScore, MatchScore, TournamentSettings } from '../../types';

/**
 * Get the effective point target for a given set index.
 * Set index 2 (the 3rd set / kill game) uses killGamePoints if configured.
 */
function getPointTarget(setIndex: number, settings: TournamentSettings): number {
  if (isKillGameSet(setIndex, settings) && settings.killGamePoints && settings.killGamePoints > 0) {
    return settings.killGamePoints;
  }
  return settings.pointsPerSet;
}

function getDeuceCap(target: number, settings: TournamentSettings): number {
  if (settings.deuceRule !== 'standard') return target;
  const configuredCap = settings.deuceCap;
  if (configuredCap && configuredCap >= target) return configuredCap;
  return target + 9;
}

function getConfiguredSetCount(settings: TournamentSettings): number {
  return Math.max(1, settings.numberOfSets || 1);
}

/**
 * Normalize stored tournament settings into the shape the scoring engine expects. EVERY consumer
 * (pages, validation, forfeits, messages) goes through this, and it is idempotent.
 *
 * - Stored numberOfSets=2 with draws off is the "2 games + kill-game tiebreaker" format. The engine
 *   models it as 3 sets where set 3 is the kill game, and marks it with `killGameFormat: true`.
 * - Anything else is returned WITHOUT killGamePoints: a best of 3 (or 1) never has a kill game, even
 *   if a stale `killGamePoints` was left in stored/synced data by an older settings screen.
 */
export function normalizeScoringSettings(settings: TournamentSettings): TournamentSettings {
  // Already normalised (marker present): leave as is so a second pass can't strip the kill game.
  if (settings.killGameFormat) return settings;
  if (settings.numberOfSets === 2 && !settings.allowMatchDraws) {
    return {
      ...settings,
      numberOfSets: 3,
      killGamePoints: settings.killGamePoints && settings.killGamePoints > 0 ? settings.killGamePoints : 3,
      killGameFormat: true,
    };
  }
  if (settings.killGamePoints === undefined && settings.killGameFormat === undefined) return settings;
  const { killGamePoints: _stale, killGameFormat: _marker, ...rest } = settings;
  return rest;
}

/** The same finals rules apply to an early fixture and its eventual bracket or final pool. */
export function getKnockoutScoringSettings(settings: TournamentSettings, finalPool = false): TournamentSettings {
  const finals = settings.knockoutSettings;
  return normalizeScoringSettings({
    ...settings,
    ...finals,
    // Optional caps belong to the selected stage.
    ...(finals ? { deuceCap: finals.deuceCap, killGamePoints: finals.killGamePoints } : {}),
    ...(finalPool ? { numberOfSets: 1, killGamePoints: undefined, killGameFormat: undefined } : {}),
    allowMatchDraws: false,
  });
}

/** True only for the real "2 games + kill game" format (see normalizeScoringSettings). */
export function usesKillGameFormat(settings: TournamentSettings): boolean {
  return !!settings.killGameFormat && getConfiguredSetCount(settings) === 3 && !!settings.killGamePoints && settings.killGamePoints > 0;
}

/**
 * Check if a given set index is a kill game set.
 */
export function isKillGameSet(setIndex: number, settings: TournamentSettings): boolean {
  return setIndex === 2 && usesKillGameFormat(settings);
}

export function isSetComplete(set: SetScore, settings: TournamentSettings, setIndex: number = 0): boolean {
  const target = getPointTarget(setIndex, settings);
  const { pair1Points: p1, pair2Points: p2 } = set;

  // Kill game: always no-deuce, first to target wins
  if (isKillGameSet(setIndex, settings)) {
    return p1 >= target || p2 >= target;
  }

  if (settings.deuceRule === 'no_deuce') {
    return p1 >= target || p2 >= target;
  }

  const maxPoints = getDeuceCap(target, settings);
  if (p1 >= maxPoints || p2 >= maxPoints) return true;
  if (p1 >= target && p1 - p2 >= 2) return true;
  if (p2 >= target && p2 - p1 >= 2) return true;

  return false;
}

export function getSetWinner(set: SetScore, settings: TournamentSettings, setIndex: number = 0): 'pair1' | 'pair2' | undefined {
  if (!isSetComplete(set, settings, setIndex)) return undefined;
  if (set.pair1Points > set.pair2Points) return 'pair1';
  if (set.pair2Points > set.pair1Points) return 'pair2';
  return undefined;
}

function getEnteredSetWinner(
  set: SetScore,
  settings: TournamentSettings,
  setIndex: number
): 'pair1' | 'pair2' | undefined {
  // Fallback for manual score entry: only accept a set as finished if the
  // higher score has reached the point target AND they're not tied. Prevents
  // in-progress scores like 5-3 or 11-7 from ending a set prematurely.
  const target = getPointTarget(setIndex, settings);
  const hi = Math.max(set.pair1Points, set.pair2Points);
  const lo = Math.min(set.pair1Points, set.pair2Points);
  if (hi < target) return undefined;
  if (hi === lo) return undefined;
  // For deuce matches, still require a 2-point lead or cap
  if (settings.deuceRule === 'standard') {
    const cap = getDeuceCap(target, settings);
    if (hi < cap && hi - lo < 2) return undefined;
  }
  return set.pair1Points > set.pair2Points ? 'pair1' : 'pair2';
}

export function validateSetScore(
  p1: number,
  p2: number,
  settings: TournamentSettings,
  setIndex: number = 0
): { valid: boolean; error?: string } {
  const target = getPointTarget(setIndex, settings);

  // Kill game: simple validation — no-deuce, max is target
  if (isKillGameSet(setIndex, settings)) {
    if (p1 < 0 || p2 < 0) return { valid: false, error: 'Points cannot be negative' };
    if (p1 > target || p2 > target) return { valid: false, error: 'Max score is ' + target + ' in kill game' };
    return { valid: true };
  }

  const maxPoints = settings.deuceRule === 'standard' ? getDeuceCap(target, settings) : target;

  if (p1 < 0 || p2 < 0) return { valid: false, error: 'Points cannot be negative' };
  if (p1 > maxPoints || p2 > maxPoints) return { valid: false, error: 'Points cannot exceed ' + maxPoints };

  const winner = Math.max(p1, p2);
  const loser = Math.min(p1, p2);

  // Game still in progress (no one reached target yet)
  if (winner < target) return { valid: true };

  if (winner >= target) {
    if (settings.deuceRule === 'no_deuce') {
      if (winner > target) return { valid: false, error: 'Max score is ' + target + ' in no-deuce mode' };
      return { valid: true };
    }
    if (winner === maxPoints) {
      if (loser !== maxPoints - 1) return { valid: false, error: 'At cap (' + maxPoints + '), loser must have ' + (maxPoints - 1) };
      return { valid: true };
    }
    if (winner - loser !== 2 && winner >= target) {
      if (loser >= target - 1) {
        return { valid: false, error: 'In deuce, winning margin must be exactly 2' };
      }
      if (winner > target) {
        return { valid: false, error: 'Score should be ' + target + ' when winning without deuce' };
      }
    }
  }

  return { valid: true };
}

export function calculateMatchScore(
  sets: SetScore[],
  pair1Id: string,
  pair2Id: string,
  settings: TournamentSettings
): MatchScore {
  const configuredSetCount = getConfiguredSetCount(settings);
  const killGameFormat = usesKillGameFormat(settings);
  const evaluatedSets = sets.slice(0, configuredSetCount);
  while (evaluatedSets.length < configuredSetCount) {
    evaluatedSets.push({ pair1Points: 0, pair2Points: 0, isComplete: false });
  }

  let setsWonByPair1 = 0;
  let setsWonByPair2 = 0;
  let totalPointsPair1 = 0;
  let totalPointsPair2 = 0;
  let completedSetCount = 0;
  const completeSets: SetScore[] = [];

  for (let index = 0; index < evaluatedSets.length; index++) {
    const set = evaluatedSets[index];
    const isKillGame = isKillGameSet(index, settings);
    const hasPoints = set.pair1Points > 0 || set.pair2Points > 0;

    // Kill game activates whenever first two sets are split 1-1
    const shouldUseKillGame = setsWonByPair1 === 1 && setsWonByPair2 === 1;
    if (isKillGame && !shouldUseKillGame) {
      continue;
    }

    const strictComplete = isSetComplete(set, settings, index);
    const strictWinner = getSetWinner(set, settings, index);
    const manualWinner = !isKillGame ? getEnteredSetWinner(set, settings, index) : undefined;
    const winner = strictWinner || manualWinner;
    const complete = strictComplete || !!winner;

    if (winner === 'pair1') setsWonByPair1++;
    if (winner === 'pair2') setsWonByPair2++;
    if (complete) completedSetCount++;

    totalPointsPair1 += set.pair1Points;
    totalPointsPair2 += set.pair2Points;

    if (hasPoints || complete) {
      completeSets.push({
        ...set,
        isComplete: complete,
        winnerId: winner === 'pair1' ? pair1Id : winner === 'pair2' ? pair2Id : undefined,
        isKillGame,
      });
    }

    const setsToWinNow = Math.floor(configuredSetCount / 2) + 1;
    if (killGameFormat) {
      if (setsWonByPair1 >= 2 || setsWonByPair2 >= 2) break;
    } else if (configuredSetCount % 2 === 1 && (setsWonByPair1 >= setsToWinNow || setsWonByPair2 >= setsToWinNow)) {
      break;
    }
  }

  const hasEvenNumberOfSets = configuredSetCount % 2 === 0;
  const setsToWin = Math.floor(configuredSetCount / 2) + 1;
  let baseMatchComplete = hasEvenNumberOfSets
    ? completedSetCount >= configuredSetCount
    : setsWonByPair1 >= setsToWin || setsWonByPair2 >= setsToWin;

  if (killGameFormat) {
    const splitFirstTwoSets = setsWonByPair1 === 1 && setsWonByPair2 === 1;
    const killGameCompleted = !!completeSets[2]?.isComplete;

    baseMatchComplete =
      setsWonByPair1 >= 2 ||
      setsWonByPair2 >= 2 ||
      (splitFirstTwoSets && killGameCompleted);
  }

  let winnerId: string | undefined;
  if (baseMatchComplete) {
    if (setsWonByPair1 > setsWonByPair2) {
      winnerId = pair1Id;
    } else if (setsWonByPair2 > setsWonByPair1) {
      winnerId = pair2Id;
    } else if (!settings.allowMatchDraws && totalPointsPair1 > totalPointsPair2) {
      winnerId = pair1Id;
    } else if (!settings.allowMatchDraws && totalPointsPair2 > totalPointsPair1) {
      winnerId = pair2Id;
    }
  }
  const drawComplete = !!settings.allowMatchDraws && baseMatchComplete && setsWonByPair1 === setsWonByPair2;
  const matchComplete = baseMatchComplete && (!!winnerId || drawComplete);

  return {
    sets: completeSets,
    setsWonByPair1,
    setsWonByPair2,
    totalPointsPair1,
    totalPointsPair2,
    winnerId,
    isComplete: matchComplete,
  };
}
