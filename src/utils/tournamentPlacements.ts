import { Match, Tournament } from '../types';
import { getBracketPlacementStatus } from './algorithms/bracketGenerator';
import { calculateKnockoutRRStandings } from './algorithms/standingsCalculator';

export interface TournamentPlacement {
  place: 1 | 2 | 3;
  pairId: string;
  teamName: string;
}

export interface TournamentPlacementSummary {
  complete: boolean;
  finalComplete: boolean;
  pendingThirdPlace: boolean;
  source: 'bracket' | 'knockout_round_robin' | 'overall_results' | 'none';
  placements: TournamentPlacement[];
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
  const slot = tournament.knockoutBracket?.slots.find((s) => s.matchId === match.id);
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
  const stats = new Map<string, {
    pairId: string;
    teamName: string;
    wins: number;
    losses: number;
    pointsFor: number;
    pointsAgainst: number;
  }>();

  matches.filter(isDone).forEach((match) => {
    [match.pair1Id, match.pair2Id].forEach((pairId) => {
      if (!pairId || stats.has(pairId)) return;
      stats.set(pairId, {
        pairId,
        teamName: pairNames.get(pairId) || 'Unknown',
        wins: 0,
        losses: 0,
        pointsFor: 0,
        pointsAgainst: 0,
      });
    });

    const p1 = stats.get(match.pair1Id);
    const p2 = stats.get(match.pair2Id);
    if (!p1 || !p2) return;

    p1.pointsFor += match.score.totalPointsPair1;
    p1.pointsAgainst += match.score.totalPointsPair2;
    p2.pointsFor += match.score.totalPointsPair2;
    p2.pointsAgainst += match.score.totalPointsPair1;

    if (match.score.winnerId === match.pair1Id) {
      p1.wins++;
      p2.losses++;
    } else if (match.score.winnerId === match.pair2Id) {
      p2.wins++;
      p1.losses++;
    }
  });

  return Array.from(stats.values())
    .sort((a, b) => {
      const pointDiffA = a.pointsFor - a.pointsAgainst;
      const pointDiffB = b.pointsFor - b.pointsAgainst;
      return b.wins - a.wins
        || pointDiffB - pointDiffA
        || b.pointsFor - a.pointsFor
        || a.teamName.localeCompare(b.teamName);
    })
    .slice(0, 3)
    .map((entry, idx) => ({
      place: (idx + 1) as 1 | 2 | 3,
      pairId: entry.pairId,
      teamName: entry.teamName,
    }));
}

export function getTournamentPlacementSummary(
  tournament: Tournament,
  matches: Match[],
  pairNames: Map<string, string>
): TournamentPlacementSummary {
  if (tournament.knockoutBracket?.slots.length) {
    const matchesById = new Map(matches.map((match) => [match.id, match]));
    const bracketMatches = tournament.knockoutBracket.slots
      .map((slot) => {
        if (!slot.matchId) return null;
        const match = matchesById.get(slot.matchId);
        if (!match) return null;
        return {
          ...match,
          pair1Id: slot.pair1Id || match.pair1Id,
          pair2Id: slot.pair2Id || match.pair2Id,
        };
      })
      .filter((match): match is Match => !!match);
    const status = getBracketPlacementStatus(tournament.knockoutBracket, bracketMatches);

    return {
      complete: status.complete,
      finalComplete: status.finalComplete,
      pendingThirdPlace: status.thirdPlacePending,
      source: 'bracket',
      placements: status.complete
        ? compactPlacements([
            placement(1, status.championId, pairNames),
            placement(2, status.runnerUpId, pairNames),
            placement(3, status.thirdPlaceId, pairNames),
          ])
        : [],
    };
  }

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
