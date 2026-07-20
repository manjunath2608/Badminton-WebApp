import { describe, it, expect } from 'vitest';
import { buildDoubleElimBracket, advanceDoubleElim } from '../doubleElimGenerator';
import type { DESlot, DoubleElimBracket } from '../../../types/doubleElim';

/** Play every currently-playable slot (pair1 always wins) until a champion emerges. */
function runToChampion(
  bracket: DoubleElimBracket,
  pickWinner: (slot: DESlot) => string = (slot) => slot.pair1Id!
): DoubleElimBracket {
  let b = bracket;
  let guard = 200;
  while (!b.championPairId && guard-- > 0) {
    const playable = b.slots.find(
      (slot) => slot.pair1Id && slot.pair2Id && !slot.winnerPairId
    );
    if (!playable) break;
    b = advanceDoubleElim(b, playable.id, pickWinner(playable));
  }
  return b;
}

/** Every LB slot must either have been decided or explicitly resolved as a bye. */
function expectNoStalledLoserSlots(bracket: DoubleElimBracket): void {
  for (const slot of bracket.slots.filter((s) => s.bracket === 'losers')) {
    expect(
      slot.winnerPairId !== undefined || slot.isBye === true,
      `LB slot ${slot.id} stalled: no winner and not resolved as bye`
    ).toBe(true);
  }
}

describe('buildDoubleElimBracket', () => {
  it('returns empty bracket for fewer than 2 pairs', () => {
    const b = buildDoubleElimBracket([]);
    expect(b.slots).toEqual([]);
    expect(b.pairCount).toBe(0);
  });

  it('builds correct slot counts for 4 teams', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D']);
    const wb = b.slots.filter(s => s.bracket === 'winners');
    const lb = b.slots.filter(s => s.bracket === 'losers');
    expect(wb).toHaveLength(3);   // R1: 2, R2 (final): 1
    expect(lb).toHaveLength(2);   // R1: 1, R2 (final): 1
    expect(b.slots.filter(s => s.bracket === 'grand_final')).toHaveLength(1);
    expect(b.slots.filter(s => s.bracket === 'reset')).toHaveLength(1);
  });

  it('builds correct slot counts for 8 teams', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    const wb = b.slots.filter(s => s.bracket === 'winners');
    const lb = b.slots.filter(s => s.bracket === 'losers');
    expect(wb).toHaveLength(7);   // R1: 4, R2: 2, R3: 1
    expect(lb).toHaveLength(6);   // R1: 2, R2: 2, R3: 1, R4: 1
    expect(b.slots.filter(s => s.bracket === 'grand_final')).toHaveLength(1);
    expect(b.slots.filter(s => s.bracket === 'reset')).toHaveLength(1);
  });

  it('seeds R1 with cross-pairing (1v8, 4v5, 3v6, 2v7)', () => {
    const b = buildDoubleElimBracket(['1', '2', '3', '4', '5', '6', '7', '8']);
    const r1 = b.slots.filter(s => s.bracket === 'winners' && s.round === 1);
    expect(r1[0].pair1Id).toBe('1');
    expect(r1[0].pair2Id).toBe('8');
    expect(r1[1].pair1Id).toBe('4');
    expect(r1[1].pair2Id).toBe('5');
  });

  it('pads with byes when not power of 2', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C']); // 3 → padded to 4
    expect(b.bracketSize).toBe(4);
    const r1 = b.slots.filter(s => s.bracket === 'winners' && s.round === 1);
    const byes = r1.filter(s => s.isBye);
    expect(byes.length).toBeGreaterThan(0);
    // Bye matches auto-resolve
    for (const slot of byes) expect(slot.winnerPairId).toBeDefined();
  });

  it('wires WB R1 winners to WB R2', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    const r1 = b.slots.filter(s => s.bracket === 'winners' && s.round === 1);
    const r2 = b.slots.filter(s => s.bracket === 'winners' && s.round === 2);
    expect(r1[0].winnerTo?.slotId).toBe(r2[0].id);
    expect(r1[1].winnerTo?.slotId).toBe(r2[0].id);
    expect(r1[0].winnerTo?.seat).toBe(1);
    expect(r1[1].winnerTo?.seat).toBe(2);
  });

  it('wires WB final winner to GF seat 1', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D']);
    const wbFinal = b.slots.find(s => s.bracket === 'winners' && s.round === 2);
    expect(wbFinal?.winnerTo?.slotId).toBe('gf');
    expect(wbFinal?.winnerTo?.seat).toBe(1);
  });

  it('wires WB R1 losers to LB R1', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    const wbR1 = b.slots.filter(s => s.bracket === 'winners' && s.round === 1);
    for (const slot of wbR1) {
      expect(slot.loserTo).toBeDefined();
      expect(slot.loserTo?.slotId).toMatch(/^lb-r1-/);
    }
  });

  it('wires LB final winner to GF seat 2', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D']);
    const lbSlots = b.slots.filter(s => s.bracket === 'losers');
    const lbFinal = lbSlots[lbSlots.length - 1];
    expect(lbFinal.winnerTo?.slotId).toBe('gf');
    expect(lbFinal.winnerTo?.seat).toBe(2);
  });
});

describe('advanceDoubleElim', () => {
  it('advances WB winner to next round and drops loser to LB', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D']);
    const wbR1m0 = b.slots.find(s => s.id === 'wb-r1-m0')!;
    // Seeding: (1,4) → (A,D); winner = A, loser = D
    const expectedLoser = wbR1m0.pair1Id === 'A' ? wbR1m0.pair2Id : wbR1m0.pair1Id;
    const next = advanceDoubleElim(b, wbR1m0.id, 'A');
    const wbR2 = next.slots.find(s => s.id === 'wb-r2-m0')!;
    expect(wbR2.pair1Id).toBe('A');
    const lbR1 = next.slots.find(s => s.id === wbR1m0.loserTo!.slotId)!;
    expect(lbR1.pair1Id === expectedLoser || lbR1.pair2Id === expectedLoser).toBe(true);
  });

  it('crowns WB winner as champion when GF.pair1 wins', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D']);
    const gf = b.slots.find(s => s.id === 'gf')!;
    gf.pair1Id = 'X'; gf.pair2Id = 'Y';
    const after = advanceDoubleElim(b, 'gf', 'X');
    expect(after.championPairId).toBe('X');
  });

  it('triggers reset when LB winner beats WB winner in GF', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D']);
    const gf = b.slots.find(s => s.id === 'gf')!;
    gf.pair1Id = 'X'; gf.pair2Id = 'Y';
    const after = advanceDoubleElim(b, 'gf', 'Y');
    const reset = after.slots.find(s => s.id === 'reset')!;
    expect(reset.pair1Id).toBe('X');
    expect(reset.pair2Id).toBe('Y');
    expect(after.championPairId).toBeUndefined();
  });

  it('crowns reset winner as champion', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D']);
    const reset = b.slots.find(s => s.id === 'reset')!;
    reset.pair1Id = 'X'; reset.pair2Id = 'Y';
    const after = advanceDoubleElim(b, 'reset', 'Y');
    expect(after.championPairId).toBe('Y');
  });

  it('runs full 4-team bracket end-to-end without crash', () => {
    let b = buildDoubleElimBracket(['A', 'B', 'C', 'D']);
    // WB R1
    b = advanceDoubleElim(b, 'wb-r1-m0', 'A');
    b = advanceDoubleElim(b, 'wb-r1-m1', 'C');
    // WB final
    b = advanceDoubleElim(b, 'wb-r2-m0', 'A');
    // LB R1: D vs B
    const lbR1 = b.slots.find(s => s.bracket === 'losers' && s.round === 1)!;
    b = advanceDoubleElim(b, lbR1.id, lbR1.pair1Id!);
    // LB R2 (LB final): LB R1 winner vs C (WB final loser)
    const lbR2 = b.slots.find(s => s.bracket === 'losers' && s.round === 2)!;
    expect(lbR2.pair1Id || lbR2.pair2Id).toBeDefined();
    b = advanceDoubleElim(b, lbR2.id, lbR2.pair1Id || lbR2.pair2Id!);
    // GF
    const gf = b.slots.find(s => s.id === 'gf')!;
    expect(gf.pair1Id).toBe('A');
    expect(gf.pair2Id).toBeDefined();
    b = advanceDoubleElim(b, 'gf', 'A');
    expect(b.championPairId).toBe('A');
  });
});

describe('losers-bracket bye handling (non-power-of-2 fields)', () => {
  it('marks LB seats fed by WB-R1 bye "losers" at build time', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E', 'F']); // 2 byes
    const wbR1Byes = b.slots.filter(s => s.bracket === 'winners' && s.round === 1 && s.isBye);
    expect(wbR1Byes.length).toBe(2);

    for (const byeSlot of wbR1Byes) {
      expect(byeSlot.loserTo).toBeDefined();
      const target = b.slots.find(s => s.id === byeSlot.loserTo!.slotId)!;
      const seatMarked = byeSlot.loserTo!.seat === 1 ? target.pair1IsBye : target.pair2IsBye;
      expect(seatMarked).toBe(true);
    }
  });

  it('6-team bracket: no LB slot stalls and a full run produces a champion', () => {
    let b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E', 'F']);
    b = runToChampion(b);

    expect(b.championPairId).toBeDefined();
    expectNoStalledLoserSlots(b);
  });

  it('6-team bracket: an LB slot with one bye seat auto-resolves when the real loser drops in', () => {
    let b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E', 'F']);
    // Find a real WB-R1 match whose loser drops into a bye-seated LB slot
    const realWbR1 = b.slots.find(s =>
      s.bracket === 'winners' && s.round === 1 && !s.isBye && s.pair1Id && s.pair2Id
      && (() => {
        const t = b.slots.find(x => x.id === s.loserTo!.slotId)!;
        return t.pair1IsBye || t.pair2IsBye;
      })()
    )!;
    expect(realWbR1).toBeDefined();

    const loserId = realWbR1.pair2Id!;
    b = advanceDoubleElim(b, realWbR1.id, realWbR1.pair1Id!);

    const lbTarget = b.slots.find(s => s.id === realWbR1.loserTo!.slotId)!;
    expect(lbTarget.winnerPairId).toBe(loserId); // auto-resolved against the phantom
    expect(lbTarget.isBye).toBe(true);

    // ...and the auto-resolved winner cascaded into the next LB slot
    const next = b.slots.find(s => s.id === lbTarget.winnerTo!.slotId)!;
    const seated = lbTarget.winnerTo!.seat === 1 ? next.pair1Id : next.pair2Id;
    expect(seated).toBe(loserId);
  });

  it('5-team bracket: two bye "losers" meeting in LB resolve to nothing and forward a bye seat', () => {
    const b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E']); // 3 byes
    const doubleBye = b.slots.find(s => s.bracket === 'losers' && s.pair1IsBye && s.pair2IsBye);
    expect(doubleBye).toBeDefined();
    expect(doubleBye!.isBye).toBe(true);
    expect(doubleBye!.winnerPairId).toBeUndefined();

    const forwarded = b.slots.find(s => s.id === doubleBye!.winnerTo!.slotId)!;
    const seatMarked = doubleBye!.winnerTo!.seat === 1 ? forwarded.pair1IsBye : forwarded.pair2IsBye;
    expect(seatMarked).toBe(true);
  });

  it('5-team bracket: no LB slot stalls and a full run produces a champion', () => {
    let b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E']);
    b = runToChampion(b);

    expect(b.championPairId).toBeDefined();
    expectNoStalledLoserSlots(b);
  });

  it('5-team bracket: full run with underdog winners still crowns a champion via reset', () => {
    let b = buildDoubleElimBracket(['A', 'B', 'C', 'D', 'E']);
    // pair2 always wins → the LB survivor wins the GF, forcing a reset
    b = runToChampion(b, (slot) => slot.pair2Id!);

    expect(b.championPairId).toBeDefined();
    expectNoStalledLoserSlots(b);
  });
});
