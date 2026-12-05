import { Match, Tournament } from '../types';
import { getBracketPlacementStatus } from './algorithms/bracketGenerator';
import { calculateGroupStandings, calculateKnockoutRRStandings } from './algorithms/standingsCalculator';
import { getBracketMatches, getPlateLabel, plateWinnerTakesThird } from './plateBracket';

export interface TournamentPlacement {
  place: 1 | 2 | 3;
  pairId: string;
  teamName: string;
  /** True when this pair is still level with another after every tiebreak. */
  tieUnresolved?: boolean;
}

export interface TournamentPlacementSummary {
  complete: boolean;
  finalComplete: boolean;
  pendingThirdPlace: boolean;
  source: 'bracket' | 'knockout_round_robin' | 'overall_results' | 'none';
  /**
   * Podium. Filled once the whole knockout stage is complete (main bracket AND plate, if any),
   * exactly as before. For the main podium while the plate is still running use `mainPlacements`.
   */
  placements: TournamentPlacement[];
  /** Additive. Main bracket finished (equals `complete` when there is no plate). */
  mainComplete?: boolean;
  /** Additive. Main podium (1st/2nd/3rd) as soon as the main bracket is complete. */
  mainPlacements?: TournamentPlacement[];
  /** Additive. Present only when the tournament has a plate bracket. */
  plate?: PlatePlacementSummary;
  /** Additive. Shortcut for plate.winner (lower-tier champion). */
  plateWinner?: TournamentPlacement;
}

export interface PlatePlacementSummary {
  /** Display label, 'Plate' unless customised. */
  label: string;
  complete: boolean;
  finalComplete: boolean;
  pendingThirdPlace: boolean;
  /** Plate podium (place 1 = plate winner, 2 = runner-up, 3 = plate third if a third-place match/bye exists). Empty until complete. */
  placements: TournamentPlacement[];
  winner?: TournamentPlacement;
  runnerUp?: TournamentPlacement;
  third?: TournamentPlacement;
}

const emptySummary: TournamentPlacementSummary = {
  complete: false,
  finalComplete: false,
  pendingThirdPlace: false,
  source: 'none',
  placements: [],
};

function isDone(match: Match): boolean {
  return match.status === 'completed' || match.status === 'forfeit';
}

function placement(place: 1 | 2 | 3, pairId: string | undefined, pairNames: Map<string, string>): TournamentPlacement | null {
  if (!pairId) return null;
  return {
    place,
    pairId,
    teamName: pairNames.get(pairId) || 'Unknown',
  };
}

function compactPlacements(placements: Array<TournamentPlacement | null>): TournamentPlacement[] {
  return placements.filter((entry): entry is TournamentPlacement => !!entry);
}

export function withBracketSlotTeams(tournament: Tournament, match: Match): Match {
  const slot = tournament.knockoutBracket?.slots?.find((s) => s.matchId === match.id)
    ?? tournament.plateBracket?.slots?.find((s) => s.matchId === match.id);
  if (!slot) return match;

  return {
    ...match,
    pair1Id: slot.pair1Id || match.pair1Id,
    pair2Id: slot.pair2Id || match.pair2Id,
  };
}

export function isDisplayableTournamentMatch(match: Match): boolean {
  return !!(match.pair1Id && match.pair2Id);
}

export function getDisplayableTournamentMatches(tournament: Tournament, matches: Match[]): Match[] {
  return matches
    .map((match) => withBracketSlotTeams(tournament, match))
    .filter(isDisplayableTournamentMatch);
}

function getOverallPlacements(matches: Match[], pairNames: Map<string, string>): TournamentPlacement[] {
  const done = matches.filter(isDone);
  const pairIds = new Set<string>();
  done.forEach((m) => {
    if (m.pair1Id) pairIds.add(m.pair1Id);
    if (m.pair2Id) pairIds.add(m.pair2Id);
  });

  // Same ranking (incl. head-to-head / mini-table tiebreaks) as the group standings table.
  return calculateGroupStandings(Array.from(pairIds), done, pairNames, 0)
    .slice(0, 3)
    .map((entry, idx) => ({
      place: (idx + 1) as 1 | 2 | 3,
      pairId: entry.pairId,
      teamName: entry.teamName,
      ...(entry.tieUnresolved ? { tieUnresolved: true } : {}),
    }));
}

export function getTournamentPlacementSummary(
  tournament: Tournament,
  matches: Match[],
  pairNames: Map<string, string>
): TournamentPlacementSummary {
  if (tournament.knockoutBracket?.slots?.length) {
    const status = getBracketPlacementStatus(
      tournament.knockoutBracket,
      getBracketMatches(tournament.knockoutBracket, matches)
    );
    const mainPlacements = status.complete
      ? compactPlacements([
          placement(1, status.championId, pairNames),
          placement(2, status.runnerUpId, pairNames),
          placement(3, status.thirdPlaceId, pairNames),
        ])
      : [];

    let plate: PlatePlacementSummary | undefined;
    if (tournament.plateBracket?.slots?.length) {
      const plateStatus = getBracketPlacementStatus(
        tournament.plateBracket,
        getBracketMatches(tournament.plateBracket, matches)
      );
      const winner = placement(1, plateStatus.championId, pairNames) ?? undefined;
      const runnerUp = placement(2, plateStatus.runnerUpId, pairNames) ?? undefined;
      const third = placement(3, plateStatus.thirdPlaceId, pairNames) ?? undefined;
      plate = {
        label: getPlateLabel(tournament),
        complete: plateStatus.complete,
        finalComplete: plateStatus.finalComplete,
        pendingThirdPlace: plateStatus.thirdPlacePending,
        placements: plateStatus.complete ? compactPlacements([winner ?? null, runnerUp ?? null, third ?? null]) : [],
        ...(plateStatus.complete && winner ? { winner } : {}),
        ...(plateStatus.complete && runnerUp ? { runnerUp } : {}),
        ...(plateStatus.complete && third ? { third } : {}),
      };
    }

    const complete = status.complete && (!plate || plate.complete);
    if (plate && plateWinnerTakesThird(tournament)) {
      // Podium: final winner, final loser, Plate winner (neither bracket plays a third-place match).
      const podium = status.complete
        ? compactPlacements([
            placement(1, status.championId, pairNames),
            placement(2, status.runnerUpId, pairNames),
            plate.winner ? { ...plate.winner, place: 3 } : null,
          ])
        : [];
      return {
        complete,
        finalComplete: status.finalComplete,
        pendingThirdPlace: !plate.complete,
        source: 'bracket',
        placements: complete ? podium : [],
        mainComplete: status.complete,
        mainPlacements: podium,
        plate,
        ...(plate.winner ? { plateWinner: plate.winner } : {}),
      };
    }
    return {
      complete,
      finalComplete: status.finalComplete,
      pendingThirdPlace: status.thirdPlacePending,
      source: 'bracket',
      placements: complete ? mainPlacements : [],
      ...(plate
        ? { mainComplete: status.complete, mainPlacements, plate, ...(plate.winner ? { plateWinner: plate.winner } : {}) }
        : {}),
    };
  }

  // A scored early final-pool fixture is only a subset of the eventual playoff.
  if (tournament.finalPoolMatchIds?.length) {
    const ids = new Set(matches.filter(m => m.tournamentId === tournament.id && m.stage === 'knockout_round_robin').map(m => m.id));
    if (tournament.finalPoolMatchIds.some(id => !ids.has(id))) return emptySummary;
  } else if (matches.some(m => m.tournamentId === tournament.id && m.earlyGroupIds)) return emptySummary;
  const roundRobinMatches = getDisplayableTournamentMatches(tournament, matches)
    .filter((match) => match.stage === 'knockout_round_robin');
  if (roundRobinMatches.length > 0) {
    const complete = roundRobinMatches.every(isDone);
    const standings = complete ? calculateKnockoutRRStandings(roundRobinMatches, pairNames) : [];
    return {
      complete,
      finalComplete: complete,
      pendingThirdPlace: false,
      source: 'knockout_round_robin',
      placements: standings.slice(0, 3).map((standing, idx) => ({
        place: (idx + 1) as 1 | 2 | 3,
        pairId: standing.pairId,
        teamName: standing.teamName,
      })),
    };
  }

  const displayableMatches = getDisplayableTournamentMatches(tournament, matches);
  const allDisplayableMatchesDone = displayableMatches.length > 0 && displayableMatches.every(isDone);
  const canRankFromOverallResults =
    allDisplayableMatchesDone
    && (tournament.format === 'round_robin' || tournament.status === 'completed');

  if (canRankFromOverallResults) {
    return {
      complete: true,
      finalComplete: true,
      pendingThirdPlace: false,
      source: 'overall_results',
      placements: getOverallPlacements(displayableMatches, pairNames),
    };
  }

  return emptySummary;
}
