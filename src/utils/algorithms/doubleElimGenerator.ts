import { DESlot, DoubleElimBracket } from '../../types/doubleElim';

/**
 * Build a Double Elimination bracket for `pairs.length` teams.
 * - Pads to the next power of 2 with byes.
 * - Byes auto-advance: a bye-vs-real match resolves immediately to the real pair.
 * - WB-R1 losers populate LB-R1.
 * - WB-R(n) losers (n>1) drop into the corresponding "drop" round of LB.
 * - LB alternates "gather" rounds (LB winners only) and "drop" rounds (LB winners + new WB losers).
 * - GF: WB winner vs LB winner. If LB winner wins, "Reset" match decides champion.
 *
 * Implementation notes:
 * - Standard ordering (no skill-based seeding cross-bracket pairing yet).
 * - Powers of 2 from 4 to 32. Below 4 → degenerates (single elim is more appropriate anyway).
 */
export function buildDoubleElimBracket(pairIds: string[]): DoubleElimBracket {
  const realCount = pairIds.length;
  if (realCount < 2) {
    return { pairCount: realCount, bracketSize: 0, slots: [] };
  }

  // Pad to next power of 2
  const bracketSize = nextPow2(realCount);
  const padded = [...pairIds];
  while (padded.length < bracketSize) padded.push(BYE);

  const wbRounds = Math.log2(bracketSize); // e.g. 8 → 3

  // ── Step 1: Build all WB slots ─────────────────────────────
  // wbSlotsByRound[round-1] = array of slots in WB round `round`
  const wbSlotsByRound: DESlot[][] = [];
  for (let r = 1; r <= wbRounds; r++) {
    const matchesInRound = bracketSize / Math.pow(2, r);
    const roundSlots: DESlot[] = [];
    for (let p = 0; p < matchesInRound; p++) {
      roundSlots.push({
        id: `wb-r${r}-m${p}`,
        bracket: 'winners',
        round: r,
        position: p,
      });
    }
    wbSlotsByRound.push(roundSlots);
  }

  // Seed WB-R1 with paired pairs
  // Standard 1v8, 4v5, 3v6, 2v7-style cross seeding for delayed final.
  const r1Pairs = standardSeedPairs(padded);
  wbSlotsByRound[0].forEach((slot, i) => {
    const [a, b] = r1Pairs[i];
    slot.pair1Id = isBye(a) ? undefined : a;
    slot.pair2Id = isBye(b) ? undefined : b;
    slot.isBye = isBye(a) || isBye(b);
    if (slot.isBye) {
      // Auto-resolve: the non-bye pair wins
      slot.winnerPairId = isBye(a) ? b : a;
    }
  });

  // ── Step 2: Build all LB slots ─────────────────────────────
  // LB has 2*(wbRounds - 1) rounds when wbRounds >= 2.
  // Pattern alternates: odd LB rounds are "drops" from corresponding WB round; even LB rounds are "gather" (LB winners only)
  // Actually the convention varies. We'll use this clean rule:
  //   - LB-R1: gather of WB-R1 losers (size = wb-r1 / 2)
  //   - LB-R2: LB-R1 winners + WB-R2 losers (size = wb-r2 = wb-r1 / 2)
  //   - LB-R3: gather of LB-R2 winners (size = wb-r2 / 2 = wb-r3)
  //   - LB-R4: LB-R3 winners + WB-R3 losers (size = wb-r3)
  //   - ... and so on
  // So for wbRounds = N: lbRounds = 2*(N-1).
  const lbRoundCount = wbRounds >= 2 ? 2 * (wbRounds - 1) : 0;
  const lbSlotsByRound: DESlot[][] = [];

  for (let r = 1; r <= lbRoundCount; r++) {
    // Determine match count for this LB round
    let count: number;
    if (r === 1) {
      count = wbSlotsByRound[0].length / 2; // WB-R1 has K matches → K losers → K/2 LB matches
    } else if (r % 2 === 0) {
      // Drop round: same as previous LB round's match count (LB winners + new WB losers, 1-to-1)
      count = lbSlotsByRound[r - 2].length;
    } else {
      // Gather round: half of previous LB round's match count
      count = lbSlotsByRound[r - 2].length / 2;
    }
    const roundSlots: DESlot[] = [];
    for (let p = 0; p < count; p++) {
      roundSlots.push({ id: `lb-r${r}-m${p}`, bracket: 'losers', round: r, position: p });
    }
    lbSlotsByRound.push(roundSlots);
  }

  // ── Step 3: Build GF + reset ───────────────────────────────
  const gfSlot: DESlot = { id: 'gf', bracket: 'grand_final', round: 1, position: 0 };
  const resetSlot: DESlot = { id: 'reset', bracket: 'reset', round: 1, position: 0 };

  // ── Step 4: Wire winnerTo / loserTo links ──────────────────

  // WB winners → next WB round (or GF for final)
  for (let r = 1; r < wbRounds; r++) {
    const thisRound = wbSlotsByRound[r - 1];
    const nextRound = wbSlotsByRound[r];
    thisRound.forEach((slot, idx) => {
      const nextSlot = nextRound[Math.floor(idx / 2)];
      slot.winnerTo = { slotId: nextSlot.id, seat: (idx % 2 === 0 ? 1 : 2) };
    });
  }
  // WB final → GF.pair1
  const wbFinal = wbSlotsByRound[wbRounds - 1][0];
  wbFinal.winnerTo = { slotId: gfSlot.id, seat: 1 };

  // WB-R1 losers → LB-R1 (cross-bracket pairing for delayed rematches)
  if (lbRoundCount >= 1) {
    const lbR1 = lbSlotsByRound[0];
    const wbR1 = wbSlotsByRound[0];
    // Standard pairing: losers of (m0, m1), (m2, m3), ... face each other
    // For delayed rematch: pair losers from opposite halves of the bracket
    wbR1.forEach((slot, idx) => {
      const targetIdx = Math.floor(idx / 2);
      const targetSlot = lbR1[targetIdx];
      slot.loserTo = { slotId: targetSlot.id, seat: (idx % 2 === 0 ? 1 : 2) };
    });
  }

  // WB-R(n) losers (n >= 2) → LB drop round = 2*(n-1)
  for (let n = 2; n <= wbRounds; n++) {
    const wbRound = wbSlotsByRound[n - 1];
    const lbDropIdx = 2 * (n - 1) - 1; // 0-indexed position in lbSlotsByRound
    if (lbDropIdx >= lbRoundCount) continue;
    const lbDropRound = lbSlotsByRound[lbDropIdx];
    // Each WB loser drops into seat 2 of the LB drop slot;
    // the winner of the previous LB gather round occupies seat 1.
    wbRound.forEach((slot, idx) => {
      const target = lbDropRound[idx];
      if (target) slot.loserTo = { slotId: target.id, seat: 2 };
    });
  }

  // LB winners → next LB round
  for (let r = 1; r < lbRoundCount; r++) {
    const thisRound = lbSlotsByRound[r - 1];
    const nextRound = lbSlotsByRound[r];
    const isCurrentDrop = r % 2 === 0; // LB R2, R4, R6 are drops; R1, R3 are gathers
    thisRound.forEach((slot, idx) => {
      let nextSlotIdx: number;
      let seat: 1 | 2;
      if (isCurrentDrop) {
        // Drop round → next is gather: pair up adjacent slots
        nextSlotIdx = Math.floor(idx / 2);
        seat = (idx % 2 === 0 ? 1 : 2);
      } else {
        // Gather round → next is drop: 1-to-1, slot occupies seat 1; WB loser is seat 2
        nextSlotIdx = idx;
        seat = 1;
      }
      const nextSlot = nextRound[nextSlotIdx];
      if (nextSlot) slot.winnerTo = { slotId: nextSlot.id, seat };
    });
  }
  // LB final winner → GF.pair2
  if (lbRoundCount > 0) {
    const lbFinal = lbSlotsByRound[lbRoundCount - 1][0];
    lbFinal.winnerTo = { slotId: gfSlot.id, seat: 2 };
  }

  // GF: if WB winner wins → champion. If LB winner wins → reset.
  // We model this as: GF.winnerTo points to reset (seat handled at completion time).
  gfSlot.winnerTo = { slotId: resetSlot.id, seat: 1 }; // placeholder; advance logic handles
  // Reset is the absolute final.

  // ── Step 5: Auto-advance byes ──────────────────────────────
  // (only WB-R1 can have byes from initial padding)
  const allSlots = [
    ...wbSlotsByRound.flat(),
    ...lbSlotsByRound.flat(),
    gfSlot,
    resetSlot,
  ];

  for (const slot of allSlots) {
    if (slot.isBye && slot.winnerPairId && slot.winnerTo) {
      const next = allSlots.find(s => s.id === slot.winnerTo!.slotId);
      if (next) {
        if (slot.winnerTo.seat === 1) next.pair1Id = slot.winnerPairId;
        else next.pair2Id = slot.winnerPairId;
      }
    }
  }

  // ── Step 6: Propagate bye "losers" into the losers bracket ────
  // A WB-R1 bye has no loser, so its loserTo seat in LB-R1 would wait
  // forever. Mark that seat as a bye seat and cascade: slots with one
  // bye seat auto-resolve once the other seat fills; slots with two
  // bye seats resolve to nothing and forward a bye seat recursively.
  for (const slot of wbSlotsByRound[0]) {
    if (slot.isBye) {
      propagateByeSeat(allSlots, slot.loserTo);
    }
  }

  return {
    pairCount: realCount,
    bracketSize,
    slots: allSlots,
  };
}

// ── Helpers ────────────────────────────────────────────────────
const BYE = '__BYE__';
const isBye = (id: string | undefined): boolean => id === BYE || !id;

function setSeat(slot: DESlot, seat: 1 | 2, pairId: string): void {
  if (seat === 1) slot.pair1Id = pairId;
  else slot.pair2Id = pairId;
}

/** Mark a seat of the linked slot as fed by a bye, then try to resolve it. */
function propagateByeSeat(slots: DESlot[], link: { slotId: string; seat: 1 | 2 } | undefined): void {
  if (!link) return;
  const target = slots.find(s => s.id === link.slotId);
  if (!target) return;
  if (link.seat === 1) target.pair1IsBye = true;
  else target.pair2IsBye = true;
  resolveByeSeats(slots, target);
}

/**
 * Auto-resolve a slot whose seat(s) are bye seats:
 * - one bye seat + the other seat occupied → the occupant wins immediately;
 * - two bye seats → the slot resolves to nothing and forwards a bye seat.
 * Winners cascade through the existing winnerTo/loserTo wiring (recursive,
 * forward-only — the bracket links form a DAG, so this terminates).
 * Grand final / reset are never auto-resolved (champion logic is explicit).
 */
function resolveByeSeats(slots: DESlot[], slot: DESlot): void {
  if (slot.winnerPairId || slot.bracket === 'grand_final' || slot.bracket === 'reset') return;

  if (slot.pair1IsBye && slot.pair2IsBye) {
    // Two phantom losers met: nothing to play, propagate the bye onward.
    if (slot.isBye) return; // already resolved as an empty bye
    slot.isBye = true;
    propagateByeSeat(slots, slot.winnerTo);
    propagateByeSeat(slots, slot.loserTo);
    return;
  }

  const winnerPairId = slot.pair1IsBye ? slot.pair2Id : slot.pair2IsBye ? slot.pair1Id : undefined;
  if (!winnerPairId) return; // no bye seat, or the real opponent hasn't arrived yet

  slot.isBye = true;
  slot.winnerPairId = winnerPairId;
  if (slot.winnerTo) {
    const next = slots.find(s => s.id === slot.winnerTo!.slotId);
    if (next) {
      setSeat(next, slot.winnerTo.seat, winnerPairId);
      resolveByeSeats(slots, next);
    }
  }
  // The "loser" of a bye resolution is a phantom — forward the bye marker.
  propagateByeSeat(slots, slot.loserTo);
}

function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return Math.max(2, p);
}

/**
 * Cross-pair seeds so #1 and #2 meet only in WB final.
 * For 8 teams: [(1,8), (4,5), (3,6), (2,7)]
 */
function standardSeedPairs<T>(seeds: T[]): [T, T][] {
  const n = seeds.length;
  const result: [T, T][] = [];
  // 1-indexed seed positions; algorithm: pair seed i with seed (n+1-i), interleave halves
  const order = computeBracketOrder(n);
  for (let i = 0; i < n; i += 2) {
    result.push([seeds[order[i] - 1], seeds[order[i + 1] - 1]]);
  }
  return result;
}

/** Compute the standard "1, n, n/2+1, n/2, ..." bracket seed order */
function computeBracketOrder(n: number): number[] {
  if (n === 2) return [1, 2];
  const half = computeBracketOrder(n / 2);
  const result: number[] = [];
  for (const seed of half) {
    result.push(seed);
    result.push(n + 1 - seed);
  }
  return result;
}

/**
 * When a match completes, advance the winner (and loser, for WB matches)
 * into the next slot. Returns a new bracket with updated slots.
 */
export function advanceDoubleElim(
  bracket: DoubleElimBracket,
  completedSlotId: string,
  winnerPairId: string,
): DoubleElimBracket {
  const slots = bracket.slots.map(s => ({ ...s }));
  const completedIdx = slots.findIndex(s => s.id === completedSlotId);
  if (completedIdx < 0) return bracket;
  const completed = slots[completedIdx];
  const loserPairId = completed.pair1Id === winnerPairId ? completed.pair2Id : completed.pair1Id;
  completed.winnerPairId = winnerPairId;

  // GF special handling: if losers-bracket pair (seat 2) wins, route to reset; else champion.
  if (completed.bracket === 'grand_final') {
    if (winnerPairId === completed.pair1Id) {
      // WB winner won → champion, no reset needed
      return { ...bracket, slots, championPairId: winnerPairId };
    } else {
      // LB winner won → bracket reset
      const reset = slots.find(s => s.id === 'reset');
      if (reset) {
        reset.pair1Id = completed.pair1Id; // WB winner (now with 1 loss)
        reset.pair2Id = completed.pair2Id; // LB winner (now with 1 loss)
      }
      return { ...bracket, slots };
    }
  }

  if (completed.bracket === 'reset') {
    return { ...bracket, slots, championPairId: winnerPairId };
  }

  // Advance winner
  if (completed.winnerTo) {
    const next = slots.find(s => s.id === completed.winnerTo!.slotId);
    if (next) {
      setSeat(next, completed.winnerTo.seat, winnerPairId);
      // Auto-resolve (and cascade) if the other seat is fed by a bye
      resolveByeSeats(slots, next);
    }
  }

  // Drop loser to LB (winners-bracket only)
  if (completed.bracket === 'winners' && completed.loserTo && loserPairId) {
    const dropTo = slots.find(s => s.id === completed.loserTo!.slotId);
    if (dropTo) {
      setSeat(dropTo, completed.loserTo.seat, loserPairId);
      // Auto-resolve (and cascade) if the loser dropped in next to a bye seat
      resolveByeSeats(slots, dropTo);
    }
  }

  return { ...bracket, slots };
}
