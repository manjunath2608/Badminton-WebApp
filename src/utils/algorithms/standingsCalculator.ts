import { GroupStanding, Match } from '../../types';
import { ensureArray } from '../firebaseSanitize';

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

      if (match.status === 'forfeit') {
        if (match.score.winnerId === match.pair1Id) {
          s1.wins++;
          s2.losses++;
          s1.setsWon += 2;
          s2.setsLost += 2;
        } else {
          s2.wins++;
          s1.losses++;
          s2.setsWon += 2;
          s1.setsLost += 2;
        }
        return;
      }

      s1.setsWon += match.score.setsWonByPair1;
      s1.setsLost += match.score.setsWonByPair2;
      s2.setsWon += match.score.setsWonByPair2;
      s2.setsLost += match.score.setsWonByPair1;

      s1.pointsFor += match.score.totalPointsPair1;
      s1.pointsAgainst += match.score.totalPointsPair2;
      s2.pointsFor += match.score.totalPointsPair2;
      s2.pointsAgainst += match.score.totalPointsPair1;

      if (match.score.winnerId === match.pair1Id) {
        s1.wins++;
        s2.losses++;
      } else if (match.score.winnerId === match.pair2Id) {
        s2.wins++;
        s1.losses++;
      }
    });

  standings.forEach(s => {
    s.setDifference = s.setsWon - s.setsLost;
    s.pointDifference = s.pointsFor - s.pointsAgainst;
  });

  const sorted = Array.from(standings.values()).sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.setDifference !== a.setDifference) return b.setDifference - a.setDifference;
    if (b.pointDifference !== a.pointDifference) return b.pointDifference - a.pointDifference;
    if (b.pointsFor !== a.pointsFor) return b.pointsFor - a.pointsFor;
    if (a.pointsAgainst !== b.pointsAgainst) return a.pointsAgainst - b.pointsAgainst;
    return a.teamName.localeCompare(b.teamName);
  });

  sorted.forEach((s, index) => {
    s.rank = index + 1;
    s.qualified = index < pairsAdvancing;
  });

  return sorted;
}
