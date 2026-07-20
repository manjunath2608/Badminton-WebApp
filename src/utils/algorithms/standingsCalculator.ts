import { GroupStanding, Match } from '../../types';
import { ensureArray } from '../firebaseSanitize';

/**
 * Knockout round-robin standing for the 3-court format.
 */
export interface KnockoutRRStanding {
  pairId: string;
  teamName: string;
  played: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  pointDifference: number;
  rank: number;
}

/**
 * Calculate standings for the knockout round-robin format (3-court).
 * Ranked by total points scored (descending), tiebreakers: point difference → wins → team name.
 */
export function calculateKnockoutRRStandings(
  matches: Match[],
  pairNames: Map<string, string>
): KnockoutRRStanding[] {
  const standings = new Map<string, KnockoutRRStanding>();

  // Collect all pair IDs from matches
  matches.forEach(m => {
    if (m.pair1Id && !standings.has(m.pair1Id)) {
      standings.set(m.pair1Id, {
        pairId: m.pair1Id,
        teamName: pairNames.get(m.pair1Id) || 'Unknown',
        played: 0, wins: 0, losses: 0,
        pointsFor: 0, pointsAgainst: 0, pointDifference: 0, rank: 0,
      });
    }
    if (m.pair2Id && !standings.has(m.pair2Id)) {
      standings.set(m.pair2Id, {
        pairId: m.pair2Id,
        teamName: pairNames.get(m.pair2Id) || 'Unknown',
        played: 0, wins: 0, losses: 0,
        pointsFor: 0, pointsAgainst: 0, pointDifference: 0, rank: 0,
      });
    }
  });

  // Aggregate stats from completed matches
  matches
    .filter(m => m.status === 'completed' || m.status === 'forfeit')
    .forEach(m => {
      const s1 = standings.get(m.pair1Id);
      const s2 = standings.get(m.pair2Id);
      if (!s1 || !s2) return;

      s1.played++;
      s2.played++;

      s1.pointsFor += m.score.totalPointsPair1;
      s1.pointsAgainst += m.score.totalPointsPair2;
      s2.pointsFor += m.score.totalPointsPair2;
      s2.pointsAgainst += m.score.totalPointsPair1;

      if (m.score.winnerId === m.pair1Id) {
        s1.wins++;
        s2.losses++;
      } else if (m.score.winnerId === m.pair2Id) {
        s2.wins++;
        s1.losses++;
      }
    });

  standings.forEach(s => {
    s.pointDifference = s.pointsFor - s.pointsAgainst;
  });

  // Sort by total points scored (descending), then point difference, then wins
  const sorted = Array.from(standings.values()).sort((a, b) => {
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
    if (b.pointDifference !== a.pointDifference) return b.pointDifference - a.pointDifference;
    if (b.wins !== a.wins) return b.wins - a.wins;
    return a.teamName.localeCompare(b.teamName);
  });

  sorted.forEach((s, i) => { s.rank = i + 1; });

  return sorted;
}

/**
 * Head-to-head tiebreaker for group standings.
 *
 * After the metric sort, when EXACTLY two pairs are tied on (wins, draws), a
 * decisive completed/forfeit match between them decides their order — the
 * head-to-head winner ranks first, overriding set/point difference. Cohorts of
 * three or more tied pairs keep the metric ordering (head-to-head is
 * ill-defined there without a mini-table). Mutates `sorted` in place.
 */
function applyHeadToHeadTiebreaker(sorted: GroupStanding[], matches: Match[]): void {
  const decisiveMatches = matches.filter(
    m => (m.status === 'completed' || m.status === 'forfeit') && !!m.score.winnerId
  );

  for (let start = 0; start < sorted.length; ) {
    let end = start + 1;
    while (
      end < sorted.length &&
      sorted[end].wins === sorted[start].wins &&
      (sorted[end].draws || 0) === (sorted[start].draws || 0)
    ) {
      end++;
    }

    if (end - start === 2) {
      const upper = sorted[start];
      const lower = sorted[start + 1];
      let upperH2hWins = 0;
      let lowerH2hWins = 0;

      decisiveMatches.forEach(m => {
        const isBetweenPair =
          (m.pair1Id === upper.pairId && m.pair2Id === lower.pairId) ||
          (m.pair1Id === lower.pairId && m.pair2Id === upper.pairId);
        if (!isBetweenPair) return;
        if (m.score.winnerId === upper.pairId) upperH2hWins++;
        if (m.score.winnerId === lower.pairId) lowerH2hWins++;
      });

      if (lowerH2hWins > upperH2hWins) {
        sorted[start] = lower;
        sorted[start + 1] = upper;
      }
    }

    start = end;
  }
}

export function calculateGroupStandings(
  pairIds: string[] | Record<string, string>,
  matches: Match[],
  pairNames: Map<string, string>,
  pairsAdvancing: number
): GroupStanding[] {
  const standings = new Map<string, GroupStanding>();
  const safePairIds = ensureArray<string>(pairIds);

  safePairIds.forEach(pairId => {
    standings.set(pairId, {
      pairId,
      teamName: pairNames.get(pairId) || 'Unknown',
      played: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      setsWon: 0,
      setsLost: 0,
      setDifference: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      pointDifference: 0,
      rank: 0,
      qualified: false,
    });
  });

  matches
    .filter(m => m.status === 'completed' || m.status === 'forfeit')
    .forEach(match => {
      const s1 = standings.get(match.pair1Id);
      const s2 = standings.get(match.pair2Id);
      if (!s1 || !s2) return;

      s1.played++;
      s2.played++;

      s1.pointsFor += match.score.totalPointsPair1;
      s1.pointsAgainst += match.score.totalPointsPair2;
      s2.pointsFor += match.score.totalPointsPair2;
      s2.pointsAgainst += match.score.totalPointsPair1;

      if (match.status === 'forfeit') {
        const setsWonByPair1 = match.score.setsWonByPair1 || (match.score.winnerId === match.pair1Id ? 2 : 0);
        const setsWonByPair2 = match.score.setsWonByPair2 || (match.score.winnerId === match.pair2Id ? 2 : 0);

        s1.setsWon += setsWonByPair1;
        s1.setsLost += setsWonByPair2;
        s2.setsWon += setsWonByPair2;
        s2.setsLost += setsWonByPair1;

        if (match.score.winnerId === match.pair1Id) {
          s1.wins++;
          s2.losses++;
        } else if (match.score.winnerId === match.pair2Id) {
          s2.wins++;
          s1.losses++;
        }
        return;
      }

      s1.setsWon += match.score.setsWonByPair1;
      s1.setsLost += match.score.setsWonByPair2;
      s2.setsWon += match.score.setsWonByPair2;
      s2.setsLost += match.score.setsWonByPair1;

      if (match.score.winnerId === match.pair1Id) {
        s1.wins++;
        s2.losses++;
      } else if (match.score.winnerId === match.pair2Id) {
        s2.wins++;
        s1.losses++;
      } else {
        s1.draws = (s1.draws || 0) + 1;
        s2.draws = (s2.draws || 0) + 1;
      }
    });

  standings.forEach(s => {
    s.setDifference = s.setsWon - s.setsLost;
    s.pointDifference = s.pointsFor - s.pointsAgainst;
  });

  const sorted = Array.from(standings.values()).sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if ((b.draws || 0) !== (a.draws || 0)) return (b.draws || 0) - (a.draws || 0);
    if (b.setDifference !== a.setDifference) return b.setDifference - a.setDifference;
    if (b.pointDifference !== a.pointDifference) return b.pointDifference - a.pointDifference;
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
    if (a.pointsAgainst !== b.pointsAgainst) return a.pointsAgainst - b.pointsAgainst;
    return a.teamName.localeCompare(b.teamName);
  });

  applyHeadToHeadTiebreaker(sorted, matches);

  sorted.forEach((s, index) => {
    s.rank = index + 1;
    s.qualified = index < pairsAdvancing;
  });

  return sorted;
}
