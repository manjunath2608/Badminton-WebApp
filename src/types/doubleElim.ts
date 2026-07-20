/**
 * Double Elimination bracket data structures.
 * Powers of 2 only for v1 (4, 8, 16, 32). Non-power-of-2 → bye-padded.
 */

export type DEBracket = 'winners' | 'losers' | 'grand_final' | 'reset';

export interface DESlot {
  id: string;                    // unique slot id, e.g. "wb-r1-m0"
  bracket: DEBracket;
  round: number;                 // 1-indexed within the bracket section
  position: number;              // 0-indexed position within the round
  pair1Id?: string;
  pair2Id?: string;
  matchId?: string;              // match record id once created (links to matchStore)
  winnerPairId?: string;         // populated when match completes
  /** Where the winner advances to (which slot, into which pair seat) */
  winnerTo?: { slotId: string; seat: 1 | 2 };
  /** Where the loser drops to (winners-bracket only; losers-bracket losers are eliminated) */
  loserTo?: { slotId: string; seat: 1 | 2 };
  /** True if this slot is a bye (auto-resolves; with two bye seats it resolves to nothing) */
  isBye?: boolean;
  /** Seat 1 is fed by a bye "loser" — no pair will ever arrive; auto-resolve once seat 2 fills */
  pair1IsBye?: boolean;
  /** Seat 2 is fed by a bye "loser" — no pair will ever arrive; auto-resolve once seat 1 fills */
  pair2IsBye?: boolean;
}

export interface DoubleElimBracket {
  pairCount: number;             // number of real (non-bye) pairs
  bracketSize: number;           // padded to next power of 2
  slots: DESlot[];               // all slots in order: WB → LB → GF → Reset
  championPairId?: string;       // populated when GF (or reset) completes
}
