import type { Match, Tournament } from '../types';
import { getBracketMatches, getPlateLabel } from './plateBracket';

export interface BracketProgress {
  done: number;
  total: number;
}

export interface KnockoutProgress {
  main: BracketProgress;
  plate?: BracketProgress & { label: string };
}

function progressOf(matches: Match[]): BracketProgress {
  // Byes are not played, so they are not part of "matches to play".
  const playable = matches.filter((m) => !m.isBye);
  return {
    total: playable.length,
    done: playable.filter((m) => m.status === 'completed' || m.status === 'forfeit').length,
  };
}

/** Played/total knockout matches for the main bracket and (when present) the Plate. */
export function getKnockoutProgress(tournament: Tournament, matches: Match[]): KnockoutProgress {
  const main = progressOf(getBracketMatches(tournament.knockoutBracket, matches));
  const hasPlate = (tournament.plateBracket?.slots?.length ?? 0) > 0;
  return {
    main,
    ...(hasPlate
      ? { plate: { ...progressOf(getBracketMatches(tournament.plateBracket, matches)), label: getPlateLabel(tournament) } }
      : {}),
  };
}
