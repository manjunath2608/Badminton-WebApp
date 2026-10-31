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
 * GroupStanding plus tie diagnostics. `tieUnresolved` is true when this pair is
 * still level with another after every tiebreak (rows are then only in
 * alphabetical display order); `tiedWithRank` is the first rank of that tie.
 */
export interface RankedGroupStanding extends GroupStanding {
  tieUnresolved?: boolean;
  tiedWithRank?: number;
}

type MiniRow = { row: GroupStanding; wins: number; setDiff: number; pointDiff: number };

function overallMetricCmp(a: GroupStanding, b: GroupStanding): number {
  return (b.setDifference - a.setDifference)
    || (b.pointDifference - a.pointDifference)
    || (b.pointsFor - a.pointsFor)
    || (a.pointsAgainst - b.pointsAgainst);
}

function byName(a: GroupStanding, b: GroupStanding): number {
  return a.teamName.localeCompare(b.teamName);
}

/** Sets won by each side of a finished match (forfeits default to 2-0 when unrecorded). */
function matchSets(m: Match): [number, number] {
  if (m.status === 'forfeit') {
    return [
      m.score.setsWonByPair1 || (m.score.winnerId === m.pair1Id ? 2 : 0),
      m.score.setsWonByPair2 || (m.score.winnerId === m.pair2Id ? 2 : 0),
    ];
  }
  return [m.score.setsWonByPair1, m.score.setsWonByPair2];
}

/**
 * Tie-break a cohort of pairs that are level on wins (and draws). Returns
 * ordered "tie groups": a group with more than one row is still tied after
 * every criterion and is unresolved.
 *
 *  - 2 pairs: head-to-head winner, else overall set diff / point diff / points.
 *  - 3+ pairs: mini-table from matches among the cohort only (wins, set diff,
 *    point diff). A partial split recurses on each remaining sub-cohort with the
 *    mini-table restarted; a cohort the mini-table cannot split at all falls
 *    back to overall set diff / point diff / points.
 */
function resolveCohort(cohort: RankedGroupStanding[], doneMatches: Match[]): RankedGroupStanding[][] {
  if (cohort.length === 1) return [cohort];

  const ids = new Set(cohort.map(r => r.pairId));
  const inner = doneMatches.filter(m => ids.has(m.pair1Id) && ids.has(m.pair2Id));

  if (cohort.length === 2) {
    const [x, y] = cohort;
    let xWins = 0;
    let yWins = 0;
    inner.forEach(m => {
      if (m.score.winnerId === x.pairId) xWins++;
      if (m.score.winnerId === y.pairId) yWins++;
    });
    if (xWins !== yWins) return xWins > yWins ? [[x], [y]] : [[y], [x]];
    const c = overallMetricCmp(x, y);
    if (c !== 0) return c < 0 ? [[x], [y]] : [[y], [x]];
    return [[x, y].sort(byName)];
  }

  const mini = new Map<string, MiniRow>(
    cohort.map(r => [r.pairId, { row: r, wins: 0, setDiff: 0, pointDiff: 0 }])
  );
  inner.forEach(m => {
    const r1 = mini.get(m.pair1Id)!;
    const r2 = mini.get(m.pair2Id)!;
    const [s1, s2] = matchSets(m);
    r1.setDiff += s1 - s2;
    r2.setDiff += s2 - s1;
    r1.pointDiff += m.score.totalPointsPair1 - m.score.totalPointsPair2;
    r2.pointDiff += m.score.totalPointsPair2 - m.score.totalPointsPair1;
    if (m.score.winnerId === m.pair1Id) r1.wins++;
    else if (m.score.winnerId === m.pair2Id) r2.wins++;
  });

  const miniCmp = (a: MiniRow, b: MiniRow) =>
    (b.wins - a.wins) || (b.setDiff - a.setDiff) || (b.pointDiff - a.pointDiff);
  const rows = Array.from(mini.values()).sort(miniCmp);

  const subCohorts: GroupStanding[][] = [];
  rows.forEach((r, i) => {
    if (i > 0 && miniCmp(rows[i - 1], r) === 0) subCohorts[subCohorts.length - 1].push(r.row);
    else subCohorts.push([r.row]);
  });

  if (subCohorts.length > 1) {
    return subCohorts.flatMap(sub => resolveCohort(sub, doneMatches));
  }

  // Mini-table could not separate anyone: overall set diff / point diff / points.
  const sorted = [...cohort].sort(overallMetricCmp);
  const groups: GroupStanding[][] = [];
  sorted.forEach((r, i) => {
    if (i > 0 && overallMetricCmp(sorted[i - 1], r) === 0) groups[groups.length - 1].push(r);
    else groups.push([r]);
  });
  return groups.map(g => g.sort(byName));
}

/**
 * Order standings: wins, draws, then per-cohort tiebreaks (see resolveCohort).
 * Pairs still tied after every criterion are listed alphabetically purely for
 * stable display and flagged with `tieUnresolved` / `tiedWithRank`.
 */
function orderStandings(rows: RankedGroupStanding[], matches: Match[]): RankedGroupStanding[] {
  const doneMatches = matches.filter(m => m.status === 'completed' || m.status === 'forfeit');
  const primary = [...rows].sort((a, b) =>
    (b.wins - a.wins) || ((b.draws || 0) - (a.draws || 0)) || byName(a, b)
  );

  const result: RankedGroupStanding[] = [];
  for (let start = 0; start < primary.length; ) {
    let end = start + 1;
    while (
      end < primary.length &&
      primary[end].wins === primary[start].wins &&
      (primary[end].draws || 0) === (primary[start].draws || 0)
    ) {
      end++;
    }
    resolveCohort(primary.slice(start, end), doneMatches).forEach(group => {
      const firstRank = result.length + 1;
      group.forEach(r => {
        if (group.length > 1) {
          r.tieUnresolved = true;
          r.tiedWithRank = firstRank;
        }
        result.push(r);
      });
    });
    start = end;
  }
  return result;
}

export function calculateGroupStandings(
  pairIds: string[] | Record<string, string>,
  matches: Match[],
  pairNames: Map<string, string>,
  pairsAdvancing: number
): RankedGroupStanding[] {
  const standings = new Map<string, RankedGroupStanding>();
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

        // Remember what the fabricated walkover score added, so cross-group seeding can take it out
        // again (qualification.ts): a walkover is a plain win, never set/point margin.
        const addShare = (row: RankedGroupStanding, mySets: number, theirSets: number, myPoints: number, theirPoints: number) => {
          const share = row.walkover ?? (row.walkover = { matches: 0, setDifference: 0, pointDifference: 0, pointsFor: 0 });
          share.matches++;
          share.setDifference += mySets - theirSets;
          share.pointDifference += myPoints - theirPoints;
          share.pointsFor += myPoints;
        };
        addShare(s1, setsWonByPair1, setsWonByPair2, match.score.totalPointsPair1, match.score.totalPointsPair2);
        addShare(s2, setsWonByPair2, setsWonByPair1, match.score.totalPointsPair2, match.score.totalPointsPair1);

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

  const sorted = orderStandings(Array.from(standings.values()), matches);

  sorted.forEach((s, index) => {
    s.rank = index + 1;
    s.qualified = index < pairsAdvancing;
  });

  return sorted;
}
