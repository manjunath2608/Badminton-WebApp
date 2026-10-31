import { v4 as uuidv4 } from 'uuid';
import { BracketSlot, KnockoutBracket, GroupStanding, Match, MatchStage } from '../../types';
import { compareWildcardCandidates, getQualifiedPairIds } from '../qualification';

export interface BracketPlacementStatus {
  championId?: string;
  runnerUpId?: string;
  thirdPlaceId?: string;
  finalComplete: boolean;
  thirdPlaceMatchRequired: boolean;
  thirdPlacePending: boolean;
  complete: boolean;
}

export interface BracketGenerationOptions {
  wildcardAdvancers?: number;
  qualifiedTeamsCount?: number;
  placementPlayoffType?: 'bracket' | 'direct_rank_matches';
}

function createEmptyMatch(tournamentId: string, stage: MatchStage): Match {
  return {
    id: uuidv4(),
    tournamentId,
    pair1Id: '',
    pair2Id: '',
    score: {
      sets: [],
      setsWonByPair1: 0,
      setsWonByPair2: 0,
      totalPointsPair1: 0,
      totalPointsPair2: 0,
      isComplete: false,
    },
    status: 'scheduled',
    stage,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Get the smallest power of 2 that is >= n
 */
function nextPowerOf2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

/**
 * Generate standard tournament seeding positions for a bracket of size n.
 * E.g., for 8: [1,8,5,4,3,6,7,2] — keeps top seeds apart.
 */
function generateSeedPositions(bracketSize: number): number[] {
  if (bracketSize === 1) return [1];
  if (bracketSize === 2) return [1, 2];

  let positions: number[] = [1, 2];
  let currentSize = 2;

  while (currentSize < bracketSize) {
    const nextSize = currentSize * 2;
    const expanded: number[] = [];
    for (let i = 0; i < positions.length; i++) {
      expanded.push(positions[i]);
      expanded.push(nextSize + 1 - positions[i]);
    }
    positions = expanded;
    currentSize = nextSize;
  }

  return positions;
}

/**
 * Determine the stage name for a given round depth from the final.
 * roundsFromFinal: 0 = final, 1 = semifinal, 2 = quarterfinal,
 * 3 = round_of_16, 4 = round_of_32, 5 = round_of_64.
 * Every round MUST get a distinct stage — bracket slot identity is
 * `${stage}:${position}`, so reusing a stage across rounds corrupts
 * winner propagation.
 */
function getStageForRound(roundsFromFinal: number): MatchStage {
  switch (roundsFromFinal) {
    case 0: return 'final';
    case 1: return 'semifinal';
    case 2: return 'quarterfinal';
    case 3: return 'round_of_16';
    case 4: return 'round_of_32';
    case 5: return 'round_of_64';
    default:
      console.warn(`getStageForRound: unsupported bracket depth ${roundsFromFinal} rounds from final; reusing round_of_64`);
      return 'round_of_64';
  }
}

/**
 * Collect qualified pairs across all groups using cross-group seeding.
 * Order: every group winner, then every runner-up, ..., then wildcards.
 * Within each finishing-rank tier teams are ordered by group-stage performance
 * (compareWildcardCandidates: win ratio, set diff, point diff, points for, name),
 * so the best group winners are the top seeds and receive any byes.
 *
 * Special case: 4 groups + 1 advancing each = Shuttle Smashers format.
 * Cross-pairing: Court 1 (A) vs Court 3 (C), Court 2 (B) vs Court 4 (D).
 * Achieved by reordering to [A, D, B, C] so bracket seeding produces:
 *   Semi 1: A vs C,  Semi 2: B vs D
 */
function collectQualifiedPairs(
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  pairsAdvancingPerGroup: number,
  options: BracketGenerationOptions = {}
): string[] {
  const qualified = getQualifiedPairIds(standingsByGroup, groupNames, pairsAdvancingPerGroup, options);

  // Shuttle Smashers 4-court cross-pairing: A vs C, B vs D
  if (groupNames.length === 4 && pairsAdvancingPerGroup === 1 && qualified.length === 4) {
    // Reorder: [A, D, B, C] so bracket seed positions [1,4,3,2] produce:
    // Semi 1: A vs C, Semi 2: B vs D
    const [a, b, c, d] = qualified;
    return [a, d, b, c];
  }

  // Super 8 cross-pairing: 4 groups × 2 advancing = 8 teams
  // Default collection: [A1, B1, C1, D1, A2, B2, C2, D2]
  // Desired QF matchups: A1 vs D2, B1 vs C2, C1 vs B2, D1 vs A2
  // Same-group teams on opposite bracket halves → can only meet in final
  // With generateSeedPositions(8) = [1,8,5,4,3,6,7,2], bracket pairs:
  //   Match 1: q[0] vs q[7], Match 2: q[4] vs q[3], Match 3: q[2] vs q[5], Match 4: q[6] vs q[1]
  // Reorder to [A1, A2, C1, C2, B1, B2, D1, D2] produces desired matchups
  if (groupNames.length === 4 && pairsAdvancingPerGroup === 2 && qualified.length === 8) {
    const A1 = qualified[0], B1 = qualified[1], C1 = qualified[2], D1 = qualified[3];
    const A2 = qualified[4], B2 = qualified[5], C2 = qualified[6], D2 = qualified[7];
    return [A1, A2, C1, C2, B1, B2, D1, D2];
  }

  return orderTiersByPerformance(qualified, standingsByGroup, groupNames, pairsAdvancingPerGroup);
}

/**
 * Re-order each finishing-rank tier of the group-slot qualifiers by performance.
 * getQualifiedPairIds lists tier by tier in group-letter order; that would hand
 * byes to Group A/B winners regardless of results. Wildcards (the tail) are
 * already sorted by performance and stay last.
 */
function orderTiersByPerformance(
  qualified: string[],
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  pairsAdvancingPerGroup: number
): string[] {
  const groupIndex = new Map(groupNames.map((name, idx) => [name, idx]));
  const ordered: string[] = [];
  for (let rank = 0; rank < pairsAdvancingPerGroup; rank++) {
    const tier: Array<{ standing: GroupStanding; groupIdx: number }> = [];
    for (const groupName of groupNames) {
      const standing = standingsByGroup.get(groupName)?.[rank];
      if (standing) tier.push({ standing, groupIdx: groupIndex.get(groupName) ?? 0 });
    }
    tier.sort((a, b) => compareWildcardCandidates(a.standing, b.standing) || a.groupIdx - b.groupIdx);
    tier.forEach(({ standing }) => ordered.push(standing.pairId));
  }
  // `ordered` is a permutation of getQualifiedPairIds' group-slot prefix (same loop).
  return [...ordered, ...qualified.slice(ordered.length)];
}

/** Round (1 = first round) in which bracket slots i and j can first meet. */
function meetingRound(i: number, j: number): number {
  let x = i ^ j;
  let r = 0;
  while (x > 0) {
    r++;
    x >>= 1;
  }
  return r;
}

/**
 * Separation pass: keep teams from the same group apart for as long as possible
 * (ideally until the final), across every round, not just the first one.
 *
 * Each same-group pair is scored by how early it could meet. A bye holder is
 * already in round 2, so it clashes with BOTH teams of its sibling first-round
 * match: distance = 2 * (meetingRound - 1) - (number of the two holding a bye).
 * Final meetings are free. The cost is the histogram of distances, compared
 * lexicographically (fewer early meetings first).
 *
 * Swaps never change who has a bye (only bye↔bye or match↔match slots swap), so
 * the top seeds keep their byes. Phase 1 swaps only within a finishing-rank tier
 * (winner↔winner, runner-up↔runner-up) preferring the closest seed; phase 2 may
 * swap across tiers when that still reduces clashes. Each applied swap strictly
 * lowers the cost, so the pass terminates; unavoidable clashes (e.g. one group)
 * are left as-is.
 */
function separateSameGroupTeams(
  bracketPairs: (string | null)[],
  qualifiedPairs: string[],
  standingsByGroup: Map<string, GroupStanding[]>
): void {
  const size = bracketPairs.length;
  const finalRound = meetingRound(0, size - 1);
  if (finalRound < 2) return;

  const groupOf = new Map<string, string>();
  const rankOf = new Map<string, number>();
  standingsByGroup.forEach((standings, groupName) => {
    standings.forEach((s, idx) => {
      groupOf.set(s.pairId, groupName);
      rankOf.set(s.pairId, idx);
    });
  });
  const seedOf = new Map<string, number>();
  qualifiedPairs.forEach((id, idx) => seedOf.set(id, idx));

  // Empty slots never move, so a slot's bye status is fixed for the whole pass.
  const occupied: number[] = [];
  const byeSlot: boolean[] = new Array(size).fill(false);
  for (let slot = 0; slot < size; slot++) {
    if (!bracketPairs[slot]) continue;
    occupied.push(slot);
    byeSlot[slot] = !bracketPairs[slot ^ 1];
  }

  const histogramLength = 2 * finalRound;
  const cost = (): number[] => {
    const hist = new Array(histogramLength).fill(0);
    const slotsByGroup = new Map<string, number[]>();
    for (const slot of occupied) {
      const group = groupOf.get(bracketPairs[slot]!);
      if (group === undefined) continue;
      const list = slotsByGroup.get(group);
      if (list) list.push(slot);
      else slotsByGroup.set(group, [slot]);
    }
    slotsByGroup.forEach((slots) => {
      for (let a = 0; a < slots.length; a++) {
        for (let b = a + 1; b < slots.length; b++) {
          const round = meetingRound(slots[a], slots[b]);
          if (round >= finalRound) continue;
          const byes = (byeSlot[slots[a]] ? 1 : 0) + (byeSlot[slots[b]] ? 1 : 0);
          hist[Math.max(0, 2 * (round - 1) - byes)]++;
        }
      }
    });
    return hist;
  };
  const compareCost = (x: number[], y: number[]): number => {
    for (let i = 0; i < x.length; i++) {
      if (x[i] !== y[i]) return x[i] - y[i];
    }
    return 0;
  };
  const swap = (x: number, y: number) => {
    const tmp = bracketPairs[x];
    bracketPairs[x] = bracketPairs[y];
    bracketPairs[y] = tmp;
  };

  for (const sameTierOnly of [true, false]) {
    let current = cost();
    for (let guard = 0; guard < size * size; guard++) {
      if (current.every((n) => n === 0)) return;
      let best: { x: number; y: number; cost: number[]; seedGap: number } | null = null;
      for (let a = 0; a < occupied.length; a++) {
        for (let b = a + 1; b < occupied.length; b++) {
          const x = occupied[a];
          const y = occupied[b];
          if (byeSlot[x] !== byeSlot[y]) continue;
          const px = bracketPairs[x]!;
          const py = bracketPairs[y]!;
          if (groupOf.get(px) === groupOf.get(py)) continue;
          if (sameTierOnly && rankOf.get(px) !== rankOf.get(py)) continue;
          swap(x, y);
          const next = cost();
          swap(x, y);
          if (compareCost(next, current) >= 0) continue;
          const seedGap = Math.abs((seedOf.get(px) ?? 0) - (seedOf.get(py) ?? 0));
          const order = best ? compareCost(next, best.cost) || seedGap - best.seedGap : -1;
          if (order < 0) best = { x, y, cost: next, seedGap };
        }
      }
      if (!best) break;
      swap(best.x, best.y);
      current = best.cost;
    }
  }
}

function generateDirectRankPlacementBracket(
  tournamentId: string,
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[]
): { bracket: KnockoutBracket; matches: Match[] } | null {
  if (groupNames.length !== 1) return null;
  const standings = standingsByGroup.get(groupNames[0]) || [];
  if (standings.length < 2) return null;

  const slots: BracketSlot[] = [];
  const matches: Match[] = [];
  const finalMatch = createEmptyMatch(tournamentId, 'final');
  finalMatch.pair1Id = standings[0]?.pairId || '';
  finalMatch.pair2Id = standings[1]?.pairId || '';
  matches.push(finalMatch);
  slots.push({
    id: uuidv4(),
    stage: 'final',
    position: 0,
    pair1Id: finalMatch.pair1Id || undefined,
    pair2Id: finalMatch.pair2Id || undefined,
    matchId: finalMatch.id,
  });

  if (standings.length >= 4) {
    const thirdMatch = createEmptyMatch(tournamentId, 'third_place');
    thirdMatch.pair1Id = standings[2]?.pairId || '';
    thirdMatch.pair2Id = standings[3]?.pairId || '';
    matches.push(thirdMatch);
    slots.push({
      id: uuidv4(),
      stage: 'third_place',
      position: 0,
      pair1Id: thirdMatch.pair1Id || undefined,
      pair2Id: thirdMatch.pair2Id || undefined,
      matchId: thirdMatch.id,
    });
  }

  return {
    bracket: { id: uuidv4(), tournamentId, slots, createdAt: new Date().toISOString() },
    matches,
  };
}

export function generateKnockoutBracket(
  tournamentId: string,
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  thirdPlacePlayoff: boolean,
  pairsAdvancingPerGroup: number = 2,
  options: BracketGenerationOptions = {}
): { bracket: KnockoutBracket; matches: Match[] } {
  if (options.placementPlayoffType === 'direct_rank_matches') {
    const placementBracket = generateDirectRankPlacementBracket(tournamentId, standingsByGroup, groupNames);
    if (placementBracket) return placementBracket;
  }

  const slots: BracketSlot[] = [];
  const matches: Match[] = [];

  // Collect all qualified pairs with proper seeding order
  const qualifiedPairs = collectQualifiedPairs(standingsByGroup, groupNames, pairsAdvancingPerGroup, options);
  const numPairs = qualifiedPairs.length;

  if (numPairs < 2) {
    return {
      bracket: { id: uuidv4(), tournamentId, slots, createdAt: new Date().toISOString() },
      matches,
    };
  }

  // Determine bracket size (power of 2)
  const bracketSize = nextPowerOf2(numPairs);

  // Calculate number of rounds
  const totalRounds = Math.log2(bracketSize);
  const seedPositions = generateSeedPositions(bracketSize);

  // Place pairs into bracket positions using seeding
  const bracketPairs: (string | null)[] = new Array(bracketSize).fill(null);
  for (let i = 0; i < bracketSize; i++) {
    const seedIndex = seedPositions[i] - 1;
    if (seedIndex < numPairs) {
      bracketPairs[i] = qualifiedPairs[seedIndex];
    }
  }

  separateSameGroupTeams(bracketPairs, qualifiedPairs, standingsByGroup);

  // Track rounds for building source references
  interface RoundInfo {
    matchId: string;
    pair1Id: string;
    pair2Id: string;
    stage: MatchStage;
    position: number;
    isBye: boolean;
  }

  const allRounds: RoundInfo[][] = [];

  // First round
  const firstRoundMatchCount = bracketSize / 2;
  const firstRoundStage = getStageForRound(totalRounds - 1);
  const firstRound: RoundInfo[] = [];

  for (let i = 0; i < firstRoundMatchCount; i++) {
    const p1 = bracketPairs[i * 2];
    const p2 = bracketPairs[i * 2 + 1];
    const isBye = p1 === null || p2 === null;

    const match = createEmptyMatch(tournamentId, firstRoundStage);
    match.pair1Id = p1 || '';
    match.pair2Id = p2 || '';

    if (isBye) {
      const winnerId = p1 || p2 || '';
      match.status = 'completed';
      match.isBye = true;
      match.score = {
        sets: [],
        setsWonByPair1: p1 ? 1 : 0,
        setsWonByPair2: p2 ? 1 : 0,
        totalPointsPair1: 0,
        totalPointsPair2: 0,
        winnerId,
        isComplete: true,
      };
      match.completedAt = new Date().toISOString();
    }

    matches.push(match);

    const slot: BracketSlot = {
      id: uuidv4(),
      stage: firstRoundStage,
      position: i,
      pair1Id: p1 || undefined,
      pair2Id: p2 || undefined,
      matchId: match.id,
    };
    if (isBye) {
      slot.winnerId = p1 || p2 || undefined;
    }
    slots.push(slot);

    firstRound.push({
      matchId: match.id,
      pair1Id: p1 || '',
      pair2Id: p2 || '',
      stage: firstRoundStage,
      position: i,
      isBye,
    });
  }
  allRounds.push(firstRound);

  // Subsequent rounds
  for (let round = 1; round < totalRounds; round++) {
    const prevRound = allRounds[round - 1];
    const currentMatchCount = prevRound.length / 2;
    const stage = getStageForRound(totalRounds - 1 - round);
    const currentRound: RoundInfo[] = [];

    for (let i = 0; i < currentMatchCount; i++) {
      const prev1 = prevRound[i * 2];
      const prev2 = prevRound[i * 2 + 1];

      const match = createEmptyMatch(tournamentId, stage);

      // If previous matches were BYEs, auto-advance the winner
      const p1Winner = prev1.isBye ? (prev1.pair1Id || prev1.pair2Id) : '';
      const p2Winner = prev2.isBye ? (prev2.pair1Id || prev2.pair2Id) : '';

      if (p1Winner) match.pair1Id = p1Winner;
      if (p2Winner) match.pair2Id = p2Winner;

      matches.push(match);

      const slot: BracketSlot = {
        id: uuidv4(),
        stage,
        position: i,
        matchId: match.id,
        pair1Source: { stage: prev1.stage, position: prev1.position, result: 'winner' },
        pair2Source: { stage: prev2.stage, position: prev2.position, result: 'winner' },
      };
      if (p1Winner) slot.pair1Id = p1Winner;
      if (p2Winner) slot.pair2Id = p2Winner;
      slots.push(slot);

      currentRound.push({
        matchId: match.id,
        pair1Id: p1Winner,
        pair2Id: p2Winner,
        stage,
        position: i,
        isBye: false,
      });
    }
    allRounds.push(currentRound);
  }

  // Third place playoff (between semifinal losers)
  if (thirdPlacePlayoff && totalRounds >= 2) {
    // Find the semifinal round
    const sfRound = allRounds.find(r => r.length > 0 && r[0].stage === 'semifinal');
    if (sfRound && sfRound.length === 2 && sfRound.every(sf => !sf.isBye)) {
      const thirdMatch = createEmptyMatch(tournamentId, 'third_place');
      matches.push(thirdMatch);
      slots.push({
        id: uuidv4(),
        stage: 'third_place',
        position: 0,
        matchId: thirdMatch.id,
        pair1Source: { stage: 'semifinal', position: sfRound[0].position, result: 'loser' },
        pair2Source: { stage: 'semifinal', position: sfRound[1].position, result: 'loser' },
      });
    }
  }

  return {
    bracket: { id: uuidv4(), tournamentId, slots, createdAt: new Date().toISOString() },
    matches,
  };
}

function getMatchForSlot(slot: BracketSlot | undefined, matchesById: Map<string, Match>): Match | undefined {
  return slot?.matchId ? matchesById.get(slot.matchId) : undefined;
}

function getSlotPairIds(slot: BracketSlot | undefined, match: Match | undefined) {
  return {
    pair1Id: slot?.pair1Id || match?.pair1Id || undefined,
    pair2Id: slot?.pair2Id || match?.pair2Id || undefined,
  };
}

function getCompletedWinner(slot: BracketSlot | undefined, match: Match | undefined): string | undefined {
  if (slot?.winnerId) return slot.winnerId;
  if ((match?.status === 'completed' || match?.status === 'forfeit') && match.score.winnerId) {
    return match.score.winnerId;
  }
  return undefined;
}

function getLoser(slot: BracketSlot, matchesById: Map<string, Match>): string | undefined {
  const match = getMatchForSlot(slot, matchesById);
  const winnerId = getCompletedWinner(slot, match);
  if (!winnerId) return undefined;

  const { pair1Id, pair2Id } = getSlotPairIds(slot, match);
  if (winnerId === pair1Id) return pair2Id;
  if (winnerId === pair2Id) return pair1Id;
  return undefined;
}

function isPlayableSlot(slot: BracketSlot, matchesById: Map<string, Match>): boolean {
  const match = getMatchForSlot(slot, matchesById);
  const { pair1Id, pair2Id } = getSlotPairIds(slot, match);
  return !!(pair1Id && pair2Id);
}

function isResolvedByeSlot(slot: BracketSlot, matchesById: Map<string, Match>): boolean {
  const match = getMatchForSlot(slot, matchesById);
  const winnerId = getCompletedWinner(slot, match);
  const { pair1Id, pair2Id } = getSlotPairIds(slot, match);
  return !!winnerId && !!(pair1Id || pair2Id) && !(pair1Id && pair2Id);
}

function slotDependsOn(candidate: BracketSlot, source: BracketSlot): boolean {
  return (
    (candidate.pair1Source?.stage === source.stage && candidate.pair1Source?.position === source.position)
    || (candidate.pair2Source?.stage === source.stage && candidate.pair2Source?.position === source.position)
  );
}

function matchHasLockedResult(match: Match | undefined): boolean {
  if (!match) return false;
  if (match.status === 'in_progress' || match.status === 'completed' || match.status === 'forfeit' || match.status === 'cancelled') {
    return true;
  }
  return !!match.score.winnerId || match.score.isComplete || (Array.isArray(match.score.sets) && match.score.sets.length > 0);
}

export function getLockedDependentBracketSlot(
  bracket: KnockoutBracket,
  sourceSlot: BracketSlot,
  matches: Match[]
): BracketSlot | undefined {
  const matchesById = new Map(matches.map(match => [match.id, match]));
  return bracket.slots.find((slot) => (
    slotDependsOn(slot, sourceSlot) && matchHasLockedResult(getMatchForSlot(slot, matchesById))
  ));
}

const STAGE_DEPTH: Partial<Record<MatchStage, number>> = {
  round_of_64: 0,
  round_of_32: 1,
  round_of_16: 2,
  quarterfinal: 3,
  semifinal: 4,
  third_place: 5,
  final: 6,
};

function isDoneMatch(match: Match | undefined): match is Match {
  return !!match && (match.status === 'completed' || match.status === 'forfeit');
}

/**
 * Self-heal a bracket from its match records.
 *
 * The match records (one Firebase child per match) are the single source of truth for results; the
 * bracket is one JSON blob that several phones rewrite as a whole, so a phone holding an older copy
 * can write back a bracket that lost another phone's winner (slot with no winnerId, missing pair id,
 * TBD final although the semi-finals are done). This rebuilds the derived slot state, round by round:
 *  - a slot's winnerId comes from its finished match (bye matches included);
 *  - a slot's team on each side comes from the slot it is fed by (winner or loser of the source),
 *    else from its own match record when the slot has none.
 * It only ever fills in or corrects from finished results; it never clears anything (a reset clears
 * slot and match together). Returns the same object when nothing needs fixing.
 */
export function reconcileBracketWithMatches(
  bracket: KnockoutBracket,
  matches: Match[]
): KnockoutBracket;
export function reconcileBracketWithMatches(
  bracket: KnockoutBracket | null | undefined,
  matches: Match[]
): KnockoutBracket | null | undefined;
export function reconcileBracketWithMatches(
  bracket: KnockoutBracket | null | undefined,
  matches: Match[]
): KnockoutBracket | null | undefined {
  if (!bracket || !Array.isArray(bracket.slots) || bracket.slots.length === 0) return bracket;

  const matchesById = new Map(matches.map((match) => [match.id, match]));
  const ordered = bracket.slots
    .map((slot, index) => ({ slot: { ...slot }, index }))
    .sort((a, b) => (STAGE_DEPTH[a.slot.stage] ?? 9) - (STAGE_DEPTH[b.slot.stage] ?? 9) || a.slot.position - b.slot.position);
  const byKey = new Map(ordered.map(({ slot }) => [`${slot.stage}:${slot.position}`, slot]));
  let changed = false;

  const setField = (slot: BracketSlot, key: 'pair1Id' | 'pair2Id' | 'winnerId', value: string | undefined) => {
    if (!value || slot[key] === value) return;
    slot[key] = value;
    changed = true;
  };

  const fedBy = (source: BracketSlot['pair1Source']): string | undefined => {
    if (!source) return undefined;
    const from = byKey.get(`${source.stage}:${source.position}`);
    if (!from?.winnerId) return undefined;
    if (source.result === 'winner') return from.winnerId;
    if (from.winnerId === from.pair1Id) return from.pair2Id;
    if (from.winnerId === from.pair2Id) return from.pair1Id;
    return undefined;
  };

  ordered.forEach(({ slot }) => {
    const match = slot.matchId ? matchesById.get(slot.matchId) : undefined;

    const fed1 = fedBy(slot.pair1Source);
    const fed2 = fedBy(slot.pair2Source);
    setField(slot, 'pair1Id', fed1);
    setField(slot, 'pair2Id', fed2);
    if (match) {
      if (!slot.pair1Id) setField(slot, 'pair1Id', match.pair1Id || undefined);
      if (!slot.pair2Id) setField(slot, 'pair2Id', match.pair2Id || undefined);
    }

    if (isDoneMatch(match) && match.score?.winnerId) {
      const winner = match.score.winnerId;
      const known = [slot.pair1Id, slot.pair2Id, match.pair1Id, match.pair2Id];
      if (known.includes(winner)) setField(slot, 'winnerId', winner);
    }
  });

  if (!changed) return bracket;
  const healed = new Map(ordered.map(({ slot, index }) => [index, slot]));
  return { ...bracket, slots: bracket.slots.map((_, index) => healed.get(index)!) };
}

export function getBracketPlacementStatus(
  bracket: KnockoutBracket | null | undefined,
  matches: Match[]
): BracketPlacementStatus {
  const empty: BracketPlacementStatus = {
    finalComplete: false,
    thirdPlaceMatchRequired: false,
    thirdPlacePending: false,
    complete: false,
  };
  if (!bracket) return empty;
  bracket = reconcileBracketWithMatches(bracket, matches) ?? bracket;

  const matchesById = new Map(matches.map(match => [match.id, match]));
  const finalSlot = bracket.slots.find(slot => slot.stage === 'final');
  const finalMatch = getMatchForSlot(finalSlot, matchesById);
  const championId = getCompletedWinner(finalSlot, finalMatch);
  const finalPairIds = getSlotPairIds(finalSlot, finalMatch);
  const runnerUpId = championId === finalPairIds.pair1Id ? finalPairIds.pair2Id
    : championId === finalPairIds.pair2Id ? finalPairIds.pair1Id
    : undefined;
  const finalComplete = !!(championId && runnerUpId);

  const semifinalSlots = bracket.slots.filter(slot => slot.stage === 'semifinal');
  const playableSemifinals = semifinalSlots.filter(slot => isPlayableSlot(slot, matchesById));
  const resolvedByeSemifinals = semifinalSlots.filter(slot => isResolvedByeSlot(slot, matchesById));
  const autoThirdPlaceId = playableSemifinals.length === 1 && resolvedByeSemifinals.length === 1
    ? getLoser(playableSemifinals[0], matchesById)
    : undefined;

  const thirdPlaceSlot = bracket.slots.find(slot => slot.stage === 'third_place');
  const thirdPlaceMatch = getMatchForSlot(thirdPlaceSlot, matchesById);
  const thirdPlacePairIds = getSlotPairIds(thirdPlaceSlot, thirdPlaceMatch);
  const hasPlayableThirdPlace = !!(thirdPlacePairIds.pair1Id && thirdPlacePairIds.pair2Id);
  const hasTwoPlayableSemifinals = semifinalSlots.length === 2 && playableSemifinals.length === 2;
  const thirdPlaceMatchRequired = !!thirdPlaceSlot && (hasPlayableThirdPlace || hasTwoPlayableSemifinals);
  const playedThirdPlaceId = thirdPlaceMatchRequired
    ? getCompletedWinner(thirdPlaceSlot, thirdPlaceMatch)
    : undefined;
  const thirdPlaceId = playedThirdPlaceId || autoThirdPlaceId;
  const thirdPlacePending = finalComplete && thirdPlaceMatchRequired && !playedThirdPlaceId;

  return {
    championId,
    runnerUpId,
    thirdPlaceId,
    finalComplete,
    thirdPlaceMatchRequired,
    thirdPlacePending,
    complete: finalComplete && !thirdPlacePending,
  };
}

export function advanceWinner(
  bracket: KnockoutBracket,
  matchId: string,
  winnerId: string,
  loserId: string,
  allMatches: Match[]
): { updatedBracket: KnockoutBracket; updatedMatches: Match[] } {
  const updatedSlots = bracket.slots.map(s => ({ ...s }));
  const updatedMatches = allMatches.map(m => ({ ...m }));

  const currentSlot = updatedSlots.find(s => s.matchId === matchId);
  if (!currentSlot) return { updatedBracket: bracket, updatedMatches: allMatches };

  currentSlot.winnerId = winnerId;

  updatedSlots.forEach(slot => {
    if (slot.pair1Source?.stage === currentSlot.stage && slot.pair1Source?.position === currentSlot.position) {
      const id = slot.pair1Source.result === 'winner' ? winnerId : loserId;
      slot.pair1Id = id;
      const match = updatedMatches.find(m => m.id === slot.matchId);
      if (match) match.pair1Id = id;
    }
    if (slot.pair2Source?.stage === currentSlot.stage && slot.pair2Source?.position === currentSlot.position) {
      const id = slot.pair2Source.result === 'winner' ? winnerId : loserId;
      slot.pair2Id = id;
      const match = updatedMatches.find(m => m.id === slot.matchId);
      if (match) match.pair2Id = id;
    }
  });

  return {
    updatedBracket: { ...bracket, slots: updatedSlots },
    updatedMatches,
  };
}
