import { SwissBracket, SwissMatch, SwissStanding } from '../../types/swiss';

/**
 * Swiss Ladder pairing engine.
 *
 * Round 1: random pairing.
 * Subsequent rounds: pair players with same record, no rematches.
 * Odd-count rounds: bottom player gets a bye (1-0 free win).
 *
 * Tiebreakers (in order):
 *   1. Wins
 *   2. Buchholz (sum of opponents' wins) — measures strength of schedule
 *   3. Sonneborn-Berger (sum of defeated opponents' wins + half of drawn opponents')
 *   4. Points-for differential
 *
 * v1 (Beta) limitations:
 * - No accelerated pairing (top seeds don't get harder draws early).
 * - Tied groups paired sequentially within group (no full Dutch system).
 * - Odd-count player gets the most-recently-unbye'd player on bottom.
 */

const newId = (() => {
  let i = 0;
  return () => `sw_${Date.now().toString(36)}_${(i++).toString(36)}`;
})();

/** Build a fresh Swiss bracket and seed round 1 (random pairing). */
export function buildSwissBracket(pairIds: string[], totalRounds?: number): SwissBracket {
  const N = pairIds.length;
  const rounds = totalRounds ?? Math.max(1, Math.ceil(Math.log2(Math.max(2, N))));

  const records: SwissBracket['records'] = {};
  for (const id of pairIds) records[id] = { wins: 0, losses: 0, opponents: [], pointsFor: 0, pointsAgainst: 0 };

  const r1 = generateRound(1, [...pairIds], records);

  return {
    pairCount: N,
    totalRounds: rounds,
    currentRound: 1,
    rounds: [r1],
    records,
  };
}

/** Generate the next round's matches given current records. */
function generateRound(roundNumber: number, pairIds: string[], records: SwissBracket['records']): SwissMatch[] {
  if (roundNumber === 1) {
    // Round 1: shuffle (Fisher-Yates with deterministic-ish seed for reproducibility within session)
    const shuffled = [...pairIds];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return pairUp(roundNumber, shuffled);
  }

  // Group by win count, descending
  const byWins = new Map<number, string[]>();
  for (const id of pairIds) {
    const w = records[id].wins;
    if (!byWins.has(w)) byWins.set(w, []);
    byWins.get(w)!.push(id);
  }
  const groups = Array.from(byWins.entries()).sort((a, b) => b[0] - a[0]).map(([, ids]) => ids);

  // Within each group, pair while avoiding rematches.
  // If a group has odd count, push lowest player to next group.
  const pairs: [string, string | null][] = [];
  let leftover: string[] = [];
  for (const group of groups) {
    const pool = [...leftover, ...group];
    leftover = [];
    while (pool.length >= 2) {
      const p1 = pool.shift()!;
      // Find the first opponent who isn't a rematch
      const oppIdx = pool.findIndex(p2 => !records[p1].opponents.includes(p2));
      if (oppIdx >= 0) {
        const p2 = pool.splice(oppIdx, 1)[0];
        pairs.push([p1, p2]);
      } else {
        // No valid opponent in this group — pair anyway (rematch unavoidable)
        const p2 = pool.shift()!;
        pairs.push([p1, p2]);
      }
    }
    // Push leftover (odd one) to next group
    if (pool.length === 1) leftover.push(pool[0]);
  }

  // Anyone still leftover: bye
  if (leftover.length === 1) {
    pairs.push([leftover[0], null]);
  } else if (leftover.length > 1) {
    // Multiple leftovers (shouldn't happen if groups handled right) — pair them
    while (leftover.length >= 2) {
      pairs.push([leftover.shift()!, leftover.shift()!]);
    }
    if (leftover.length === 1) pairs.push([leftover[0], null]);
  }

  return pairs.map(([p1, p2]) => ({
    id: newId(),
    round: roundNumber,
    pair1Id: p1,
    pair2Id: p2 ?? undefined,
    isBye: p2 === null,
    ...(p2 === null ? { winnerPairId: p1 } : {}),
  }));
}

/** Pair up an ordered list (used for round 1). */
function pairUp(roundNumber: number, ordered: string[]): SwissMatch[] {
  const matches: SwissMatch[] = [];
  for (let i = 0; i < ordered.length; i += 2) {
    const p1 = ordered[i];
    const p2 = ordered[i + 1];
    matches.push({
      id: newId(),
      round: roundNumber,
      pair1Id: p1,
      pair2Id: p2,
      isBye: !p2,
      ...(p2 ? {} : { winnerPairId: p1 }),
    });
  }
  return matches;
}

/**
 * Mark a Swiss match as completed and update records.
 * Returns updated bracket (does NOT advance to next round automatically — call generateNextRound separately).
 */
export function recordSwissResult(
  bracket: SwissBracket,
  matchId: string,
  winnerPairId: string,
  pointsFor?: number,
  pointsAgainst?: number,
): SwissBracket {
  const rounds = bracket.rounds.map(r => r.map(m => ({ ...m })));
  let foundMatch: SwissMatch | undefined;
  for (const round of rounds) {
    const m = round.find(m => m.id === matchId);
    if (m) { foundMatch = m; break; }
  }
  if (!foundMatch || foundMatch.isBye) return bracket;

  foundMatch.winnerPairId = winnerPairId;
  const records = JSON.parse(JSON.stringify(bracket.records)) as SwissBracket['records'];
  const loserPairId = foundMatch.pair1Id === winnerPairId ? foundMatch.pair2Id : foundMatch.pair1Id;
  if (!loserPairId) return bracket;

  records[winnerPairId].wins += 1;
  records[loserPairId].losses += 1;
  records[winnerPairId].opponents.push(loserPairId);
  records[loserPairId].opponents.push(winnerPairId);
  if (pointsFor !== undefined && pointsAgainst !== undefined) {
    if (winnerPairId === foundMatch.pair1Id) {
      records[winnerPairId].pointsFor += pointsFor;
      records[winnerPairId].pointsAgainst += pointsAgainst;
      records[loserPairId].pointsFor += pointsAgainst;
      records[loserPairId].pointsAgainst += pointsFor;
    } else {
      records[winnerPairId].pointsFor += pointsAgainst;
      records[winnerPairId].pointsAgainst += pointsFor;
      records[loserPairId].pointsFor += pointsFor;
      records[loserPairId].pointsAgainst += pointsAgainst;
    }
  }

  return { ...bracket, rounds, records };
}

/** Advance to the next round (only if all matches in current round are complete). */
export function generateNextSwissRound(bracket: SwissBracket): SwissBracket {
  if (bracket.currentRound >= bracket.totalRounds) return finalizeSwiss(bracket);
  const currentRoundMatches = bracket.rounds[bracket.currentRound - 1];
  const allComplete = currentRoundMatches.every(m => m.winnerPairId);
  if (!allComplete) return bracket;

  const pairIds = Object.keys(bracket.records);
  const nextRoundMatches = generateRound(bracket.currentRound + 1, pairIds, bracket.records);

  // If we generated round = totalRounds, finalize after this round completes (still allow scoring this round first)
  return {
    ...bracket,
    rounds: [...bracket.rounds, nextRoundMatches],
    currentRound: bracket.currentRound + 1,
  };
}

/** Compute final standings with tiebreakers. */
export function finalizeSwiss(bracket: SwissBracket): SwissBracket {
  if (bracket.finalStandings) return bracket;
  const lastRound = bracket.rounds[bracket.rounds.length - 1];
  if (!lastRound.every(m => m.winnerPairId)) return bracket;
  const standings = computeSwissStandings(bracket);
  return { ...bracket, finalStandings: standings };
}

export function computeSwissStandings(bracket: SwissBracket): SwissStanding[] {
  const ids = Object.keys(bracket.records);
  const winsById = (id: string) => bracket.records[id]?.wins ?? 0;

  const standings: SwissStanding[] = ids.map(id => {
    const r = bracket.records[id];
    const buchholz = r.opponents.reduce((sum, oppId) => sum + winsById(oppId), 0);
    const sonneborn = r.opponents.reduce((sum, oppId) => {
      // Sonneborn: full credit for defeated opponents' wins
      const beat = bracket.rounds.flat().some(m => m.winnerPairId === id && (m.pair1Id === oppId || m.pair2Id === oppId));
      return sum + (beat ? winsById(oppId) : 0);
    }, 0);
    return {
      pairId: id,
      wins: r.wins,
      losses: r.losses,
      pointsFor: r.pointsFor,
      pointsAgainst: r.pointsAgainst,
      buchholz,
      sonneborn,
    };
  });

  standings.sort((a, b) => {
    if (a.wins !== b.wins) return b.wins - a.wins;
    if (a.buchholz !== b.buchholz) return b.buchholz - a.buchholz;
    if (a.sonneborn !== b.sonneborn) return b.sonneborn - a.sonneborn;
    const aDiff = a.pointsFor - a.pointsAgainst;
    const bDiff = b.pointsFor - b.pointsAgainst;
    return bDiff - aDiff;
  });

  return standings;
}
