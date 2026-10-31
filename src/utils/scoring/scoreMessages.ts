import { TournamentSettings } from '../../types';
import { normalizeScoringSettings, usesKillGameFormat } from './badmintonRules';

export function describeScoringFormat(rawSettings: TournamentSettings): string {
  const settings = normalizeScoringSettings(rawSettings);
  const deuce = settings.deuceRule === 'standard'
    ? `, deuce cap ${settings.deuceCap || settings.pointsPerSet + 9}`
    : ', no deuce';
  const points = `${settings.pointsPerSet} pts${deuce}`;
  if (usesKillGameFormat(settings)) {
    return `${points}, best of 2 games + ${settings.killGamePoints}-point tiebreaker`;
  }

  if (settings.numberOfSets === 2 && settings.allowMatchDraws) {
    return `${points}, 2 games, draws allowed`;
  }

  if (settings.numberOfSets === 1) {
    return `${points}, single set`;
  }

  return `${points}, best of ${settings.numberOfSets}`;
}

export function incompleteMatchMessage(settings: TournamentSettings): string {
  return `This score does not complete the match under the current rules (${describeScoringFormat(settings)}). Complete the required set scores before saving. If the tournament should use different scoring, update Setup first.`;
}
