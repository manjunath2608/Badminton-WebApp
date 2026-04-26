import { describe, it, expect, vi, beforeEach } from 'vitest';
import { buildSwissBracket, recordSwissResult, generateNextSwissRound, computeSwissStandings } from '../swissPairing';

// Make Math.random deterministic so tests pairing in round 1 is stable
beforeEach(() => {
  let n = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    n += 0.314159;
    return (n - Math.floor(n));
  });
});

describe('buildSwissBracket', () => {
  it('seeds round 1 matches for 4 players', () => {
    const b = buildSwissBracket(['A', 'B', 'C', 'D']);
    expect(b.pairCount).toBe(4);
    expect(b.totalRounds).toBe(2);
    expect(b.rounds).toHaveLength(1);
    expect(b.rounds[0]).toHaveLength(2);
    expect(b.currentRound).toBe(1);
  });

  it('initializes records for all players', () => {
    const b = buildSwissBracket(['A', 'B', 'C', 'D']);
    for (const id of ['A', 'B', 'C', 'D']) {
      expect(b.records[id]).toEqual({ wins: 0, losses: 0, opponents: [], pointsFor: 0, pointsAgainst: 0 });
    }
  });

  it('handles odd count with a bye', () => {
    const b = buildSwissBracket(['A', 'B', 'C']);
    const byeMatches = b.rounds[0].filter(m => m.isBye);
    expect(byeMatches).toHaveLength(1);
    expect(byeMatches[0].winnerPairId).toBeDefined();
  });

  it('respects custom totalRounds', () => {
    const b = buildSwissBracket(['A', 'B', 'C', 'D'], 5);
    expect(b.totalRounds).toBe(5);
  });
});

describe('recordSwissResult', () => {
  it('updates wins/losses + opponents list', () => {
    let b = buildSwissBracket(['A', 'B', 'C', 'D']);
    const m = b.rounds[0][0];
    const winnerId = m.pair1Id;
    const loserId = m.pair2Id!;
    b = recordSwissResult(b, m.id, winnerId);
    expect(b.records[winnerId].wins).toBe(1);
    expect(b.records[loserId].losses).toBe(1);
    expect(b.records[winnerId].opponents).toContain(loserId);
    expect(b.records[loserId].opponents).toContain(winnerId);
  });

  it('tracks pointsFor / pointsAgainst when provided', () => {
    let b = buildSwissBracket(['A', 'B']);
    const m = b.rounds[0][0];
    b = recordSwissResult(b, m.id, m.pair1Id, 21, 15);
    expect(b.records[m.pair1Id].pointsFor).toBe(21);
    expect(b.records[m.pair1Id].pointsAgainst).toBe(15);
    expect(b.records[m.pair2Id!].pointsFor).toBe(15);
    expect(b.records[m.pair2Id!].pointsAgainst).toBe(21);
  });
});

describe('generateNextSwissRound', () => {
  it('does nothing if current round incomplete', () => {
    const b = buildSwissBracket(['A', 'B', 'C', 'D']);
    const next = generateNextSwissRound(b);
    expect(next.rounds.length).toBe(1);
    expect(next.currentRound).toBe(1);
  });

  it('pairs by win count after round 1', () => {
    let b = buildSwissBracket(['A', 'B', 'C', 'D']);
    // Resolve all matches in round 1
    for (const m of b.rounds[0]) {
      b = recordSwissResult(b, m.id, m.pair1Id);
    }
    b = generateNextSwissRound(b);
    expect(b.rounds.length).toBe(2);
    expect(b.currentRound).toBe(2);
    // Round 2: winners face winners, losers face losers
    const r2 = b.rounds[1];
    expect(r2).toHaveLength(2);
    for (const m of r2) {
      const w1 = b.records[m.pair1Id].wins;
      const w2 = b.records[m.pair2Id!].wins;
      expect(w1).toBe(w2);
    }
  });

  it('avoids rematches when possible', () => {
    let b = buildSwissBracket(['A', 'B', 'C', 'D']);
    const r1 = b.rounds[0];
    for (const m of r1) {
      b = recordSwissResult(b, m.id, m.pair1Id);
    }
    b = generateNextSwissRound(b);
    const r2 = b.rounds[1];
    // No round-2 match should pair the same opponents as in round 1
    for (const m2 of r2) {
      const r1HadThisPairing = r1.some(m1 =>
        (m1.pair1Id === m2.pair1Id && m1.pair2Id === m2.pair2Id) ||
        (m1.pair1Id === m2.pair2Id && m1.pair2Id === m2.pair1Id)
      );
      expect(r1HadThisPairing).toBe(false);
    }
  });
});

describe('computeSwissStandings', () => {
  it('sorts by wins descending', () => {
    let b = buildSwissBracket(['A', 'B', 'C', 'D']);
    // Simulate: A beats B, C beats D, then A beats C, D beats B
    for (const m of b.rounds[0]) b = recordSwissResult(b, m.id, m.pair1Id);
    b = generateNextSwissRound(b);
    for (const m of b.rounds[1]) b = recordSwissResult(b, m.id, m.pair1Id);
    const standings = computeSwissStandings(b);
    expect(standings).toHaveLength(4);
    // Top has the most wins
    expect(standings[0].wins).toBeGreaterThanOrEqual(standings[1].wins);
    expect(standings[1].wins).toBeGreaterThanOrEqual(standings[2].wins);
  });

  it('uses Buchholz as primary tiebreaker when wins are tied', () => {
    let b = buildSwissBracket(['A', 'B', 'C', 'D']);
    // After all play, compare Buchholz
    for (const m of b.rounds[0]) b = recordSwissResult(b, m.id, m.pair1Id);
    b = generateNextSwissRound(b);
    for (const m of b.rounds[1]) b = recordSwissResult(b, m.id, m.pair1Id);
    const standings = computeSwissStandings(b);
    // Same wins → bigger Buchholz first
    for (let i = 0; i < standings.length - 1; i++) {
      if (standings[i].wins === standings[i + 1].wins) {
        expect(standings[i].buchholz).toBeGreaterThanOrEqual(standings[i + 1].buchholz);
      }
    }
  });
});
