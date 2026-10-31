import { describe, expect, it } from 'vitest';
import type { GroupStanding, Match } from '../../types';
import { calculateGroupStandings } from '../algorithms/standingsCalculator';
import { generateKnockoutBracket } from '../algorithms/bracketGenerator';
import { compareWildcardCandidates, getQualifiedPairIds, getSeedingMetrics } from '../qualification';

/**
 * A walkover is stored as a fabricated score (30-0 in a one-set group stage). For bye order and
 * wildcard ranking across groups it must count as a plain win and nothing else.
 */

let seq = 0;
function groupMatch(groupId: string, p1: string, p2: string, pts1: number, pts2: number, status: Match['status'] = 'completed'): Match {
  const winnerId = pts1 > pts2 ? p1 : p2;
  return {
    id: `m${++seq}`, tournamentId: 't', pair1Id: p1, pair2Id: p2, stage: 'group', groupId, status, createdAt: 'x',
    score: {
      sets: [{ pair1Points: pts1, pair2Points: pts2, isComplete: true, winnerId }],
      setsWonByPair1: pts1 > pts2 ? 1 : 0, setsWonByPair2: pts2 > pts1 ? 1 : 0,
      totalPointsPair1: pts1, totalPointsPair2: pts2, winnerId, isComplete: true,
    },
  };
}
const forfeit = (groupId: string, winner: string, loser: string) => groupMatch(groupId, winner, loser, 30, 0, 'forfeit');

function names(...ids: string[]) {
  return new Map(ids.map((id) => [id, id]));
}

/**
 * Mixed shape: 3 groups of 3. Group A and C winners each have one walkover win (30-0 against a
 * withdrawn team) plus one real win by only 6 points. Group B winner "Gloria" won both real
 * matches by 18 and 16 (+17 per match).
 */
function mixedWorld() {
  const A = ['A1', 'A2', 'A3'];
  const B = ['Gloria', 'B2', 'B3'];
  const C = ['C1', 'C2', 'C3'];
  const matchesA = [forfeit('A', 'A1', 'A3'), groupMatch('A', 'A1', 'A2', 30, 24), forfeit('A', 'A2', 'A3')];
  const matchesB = [groupMatch('B', 'Gloria', 'B2', 30, 12), groupMatch('B', 'Gloria', 'B3', 30, 14), groupMatch('B', 'B2', 'B3', 30, 20)];
  const matchesC = [forfeit('C', 'C1', 'C3'), groupMatch('C', 'C1', 'C2', 30, 24), forfeit('C', 'C2', 'C3')];
  const pairNames = names(...A, ...B, ...C);
  const standings = new Map<string, GroupStanding[]>([
    ['A', calculateGroupStandings(A, matchesA, pairNames, 2)],
    ['B', calculateGroupStandings(B, matchesB, pairNames, 2)],
    ['C', calculateGroupStandings(C, matchesC, pairNames, 2)],
  ]);
  return { standings, groupNames: ['A', 'B', 'C'] };
}

describe('walkovers in cross-group seeding', () => {
  it('records the walkover share in the standings without changing the displayed totals', () => {
    const { standings } = mixedWorld();
    const a1 = standings.get('A')!.find((s) => s.pairId === 'A1')!;
    expect(a1.played).toBe(2);
    expect(a1.pointDifference).toBe(30 + 6);
    expect(a1.walkover).toEqual({ matches: 1, setDifference: 1, pointDifference: 30, pointsFor: 30 });
    expect(standings.get('B')!.every((s) => s.walkover === undefined)).toBe(true);
  });

  it('computes margins over real matches only, but counts the walkover win in the win ratio', () => {
    const { standings } = mixedWorld();
    const a1 = standings.get('A')!.find((s) => s.pairId === 'A1')!;
    expect(getSeedingMetrics(a1)).toEqual({ winRatio: 1, setDiff: 1, pointDiff: 6, pointsFor: 30 });
    const gloria = standings.get('B')!.find((s) => s.pairId === 'Gloria')!;
    expect(getSeedingMetrics(gloria)).toMatchObject({ winRatio: 1, pointDiff: 17 });
  });

  it('gives the byes to the winners with the best real results, not to the 30-0 walkovers', () => {
    const { standings, groupNames } = mixedWorld();
    // Sanity: with the walkover points counted raw, A1 / C1 (+18) would outrank Gloria (+17).
    const raw = (s: GroupStanding) => ({ ...s, walkover: undefined });
    const a1Raw = raw(standings.get('A')!.find((s) => s.pairId === 'A1')!);
    const gloriaRaw = raw(standings.get('B')!.find((s) => s.pairId === 'Gloria')!);
    expect(compareWildcardCandidates(a1Raw, gloriaRaw)).toBeLessThan(0);

    const { matches } = generateKnockoutBracket('t', standings, groupNames, true, 2);
    const byeTeams = matches.filter((m) => m.isBye).map((m) => m.pair1Id || m.pair2Id).sort();
    // 6 teams -> 2 byes: Gloria (+17 real) first, then the A1/C1 tie broken by name.
    expect(byeTeams).toEqual(['A1', 'Gloria']);
  });

  it('ranks runner-ups without the walkover margin too', () => {
    // Rohit: a 30-0 walkover win plus a real 10-30 loss. Mia: real 30-10 win and 18-30 loss.
    const rohit: GroupStanding = {
      pairId: 'rohit', teamName: 'Rohit', played: 2, wins: 1, losses: 1, setsWon: 1, setsLost: 1,
      setDifference: 0, pointsFor: 40, pointsAgainst: 30, pointDifference: 10, rank: 2, qualified: false,
      walkover: { matches: 1, setDifference: 1, pointDifference: 30, pointsFor: 30 },
    };
    const mia: GroupStanding = {
      pairId: 'mia', teamName: 'Mia', played: 2, wins: 1, losses: 1, setsWon: 1, setsLost: 1,
      setDifference: 0, pointsFor: 48, pointsAgainst: 40, pointDifference: 8, rank: 2, qualified: false,
    };
    // Raw totals put Rohit ahead (+5 vs +4 per match) only because of the 30-0.
    expect(compareWildcardCandidates({ ...rohit, walkover: undefined }, mia)).toBeLessThan(0);
    expect(compareWildcardCandidates(rohit, mia)).toBeGreaterThan(0);
  });

  it('picks the wildcard by real margin, not by a walkover', () => {
    const { standings, groupNames } = mixedWorld();
    const ids = getQualifiedPairIds(standings, groupNames, 1, { wildcardAdvancers: 1 });
    // 3 winners + 1 wildcard runner-up. A2 and C2 each have a walkover win and a real loss.
    expect(ids).toHaveLength(4);
  });

  it('a team whose matches were all walkovers has a neutral margin and a full win ratio', () => {
    const s: GroupStanding = {
      pairId: 'x', teamName: 'X', played: 2, wins: 2, losses: 0, setsWon: 2, setsLost: 0,
      setDifference: 2, pointsFor: 60, pointsAgainst: 0, pointDifference: 60, rank: 1, qualified: true,
      walkover: { matches: 2, setDifference: 2, pointDifference: 60, pointsFor: 60 },
    };
    expect(getSeedingMetrics(s)).toEqual({ winRatio: 1, setDiff: 0, pointDiff: 0, pointsFor: 0 });
  });
});
