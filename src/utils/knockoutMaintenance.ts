import { BracketSlot, Court, KnockoutBracket, Match, MatchScore } from '../types';
import { advanceWinner } from './algorithms/bracketGenerator';

export function emptyMatchScore(): MatchScore {
  return {
    sets: [],
    setsWonByPair1: 0,
    setsWonByPair2: 0,
    totalPointsPair1: 0,
    totalPointsPair2: 0,
    isComplete: false,
  };
}

export function isKnockoutMatch(match: Match): boolean {
  return match.stage !== 'group';
}

// Cancelling a score entry returns an early fixture to scheduled. Until the draw is
// published this empty record is a projection and must follow corrected group results.
export function isUnplayedEarlyFixture(match: Match): boolean {
  return !!match.earlyGroupIds && match.status === 'scheduled' && !match.score.isComplete
    && !match.score.winnerId && !Object.keys(match.score.sets || {}).length;
}

export function groupResultFeedsKnockout(match: Match, matches: Match[]): boolean {
  if (match.stage !== 'group') return false;
  const decided = match.status === 'completed' || match.status === 'forfeit';
  return matches.some(next => next.tournamentId === match.tournamentId && isKnockoutMatch(next)
    && (!next.earlyGroupIds || (decided && !!match.groupId && next.earlyGroupIds.includes(match.groupId) && !isUnplayedEarlyFixture(next))));
}

export function isManualKnockoutResult(match: Match): boolean {
  if (!isKnockoutMatch(match)) return false;
  if (match.status === 'in_progress' || match.status === 'forfeit' || match.status === 'cancelled') return true;
  if (Array.isArray(match.score.sets) && match.score.sets.length > 0) return true;
  return match.status === 'completed' && !!match.pair1Id && !!match.pair2Id;
}

export function hasManualKnockoutResults(matches: Match[]): boolean {
  return matches.some(isManualKnockoutResult);
}

export function getKnockoutMatchIds(matches: Match[]): string[] {
  return matches.filter(isKnockoutMatch).map((match) => match.id);
}

function slotKey(slot: BracketSlot): string {
  return `${slot.stage}:${slot.position}`;
}

function sourceKey(source: BracketSlot['pair1Source']): string | undefined {
  return source ? `${source.stage}:${source.position}` : undefined;
}

function slotDependsOnAffected(slot: BracketSlot, affectedKeys: Set<string>): boolean {
  const pair1Key = sourceKey(slot.pair1Source);
  const pair2Key = sourceKey(slot.pair2Source);
  return (!!pair1Key && affectedKeys.has(pair1Key)) || (!!pair2Key && affectedKeys.has(pair2Key));
}

export function getAffectedBracketSlots(bracket: KnockoutBracket, sourceSlot: BracketSlot): BracketSlot[] {
  const affectedKeys = new Set<string>([slotKey(sourceSlot)]);
  let changed = true;

  while (changed) {
    changed = false;
    bracket.slots.forEach((slot) => {
      const key = slotKey(slot);
      if (!affectedKeys.has(key) && slotDependsOnAffected(slot, affectedKeys)) {
        affectedKeys.add(key);
        changed = true;
      }
    });
  }

  return bracket.slots.filter((slot) => affectedKeys.has(slotKey(slot)));
}

export function resetBracketProgressFromSlot(
  bracket: KnockoutBracket,
  sourceSlot: BracketSlot,
  matches: Match[]
): { bracket: KnockoutBracket; matches: Match[]; affectedMatchIds: string[] } {
  const sourceKeyValue = slotKey(sourceSlot);
  const affectedSlots = getAffectedBracketSlots(bracket, sourceSlot);
  const affectedKeys = new Set(affectedSlots.map(slotKey));
  const affectedMatchIds = affectedSlots
    .map((slot) => slot.matchId)
    .filter((matchId): matchId is string => !!matchId);

  const resetSlots = bracket.slots.map((slot) => {
    if (!affectedKeys.has(slotKey(slot))) return { ...slot };

    const next: BracketSlot = { ...slot, winnerId: undefined };
    if (slotKey(slot) !== sourceKeyValue) {
      if (sourceKey(next.pair1Source) && affectedKeys.has(sourceKey(next.pair1Source)!)) {
        next.pair1Id = undefined;
      }
      if (sourceKey(next.pair2Source) && affectedKeys.has(sourceKey(next.pair2Source)!)) {
        next.pair2Id = undefined;
      }
    }
    return next;
  });

  const slotByMatchId = new Map(resetSlots
    .filter((slot) => slot.matchId)
    .map((slot) => [slot.matchId!, slot]));

  const resetMatches = matches.map((match) => {
    if (!affectedMatchIds.includes(match.id)) return { ...match };
    const slot = slotByMatchId.get(match.id);
    return {
      ...match,
      pair1Id: slot?.pair1Id || '',
      pair2Id: slot?.pair2Id || '',
      score: emptyMatchScore(),
      status: 'scheduled' as const,
      courtId: undefined,
      scheduledTime: undefined,
      startedAt: undefined,
      completedAt: undefined,
    };
  });

  return {
    bracket: { ...bracket, slots: resetSlots },
    matches: resetMatches,
    affectedMatchIds,
  };
}

/**
 * Courts that are held by one of these matches (court.currentMatchId). Use the court records,
 * not match.courtId: a reset clears match.courtId, and a court now held by another match must stay.
 */
export function getCourtIdsHeldByMatches(courts: Court[], matchIds: string[]): string[] {
  const ids = new Set(matchIds);
  return courts
    .filter((court) => !!court.currentMatchId && ids.has(court.currentMatchId))
    .map((court) => court.id);
}

export interface WithdrawnWalkover {
  matchId: string;
  winnerId: string;
  loserId: string;
}

/** Slot teams overlaid on the bracket's matches (the slot is the source of truth for who plays). */
function overlayBracketMatches(bracket: KnockoutBracket, matches: Match[]): Match[] {
  const byId = new Map(matches.map((match) => [match.id, match]));
  return bracket.slots
    .map((slot) => {
      const match = slot.matchId ? byId.get(slot.matchId) : undefined;
      if (!match) return null;
      return { ...match, pair1Id: slot.pair1Id || match.pair1Id, pair2Id: slot.pair2Id || match.pair2Id };
    })
    .filter((match): match is Match => !!match);
}

/**
 * A bracket match whose teams are both known, that has not started, and where exactly one team has
 * withdrawn: it is a walkover for the other team. Both teams withdrawn is left for a manual decision.
 */
export function findWithdrawnWalkover(
  bracket: KnockoutBracket,
  matches: Match[],
  withdrawnPairIds: ReadonlySet<string>,
  skipMatchIds: ReadonlySet<string> = new Set()
): WithdrawnWalkover | undefined {
  const byId = new Map(overlayBracketMatches(bracket, matches).map((match) => [match.id, match]));
  for (const slot of bracket.slots) {
    if (!slot.matchId || slot.winnerId || skipMatchIds.has(slot.matchId)) continue;
    const match = byId.get(slot.matchId);
    if (!match || match.status !== 'scheduled' || match.isBye) continue;
    if (!match.pair1Id || !match.pair2Id) continue;
    const pair1Out = withdrawnPairIds.has(match.pair1Id);
    const pair2Out = withdrawnPairIds.has(match.pair2Id);
    if (pair1Out === pair2Out) continue;
    return pair1Out
      ? { matchId: match.id, winnerId: match.pair2Id, loserId: match.pair1Id }
      : { matchId: match.id, winnerId: match.pair1Id, loserId: match.pair2Id };
  }
  return undefined;
}

export interface WalkoverBrackets {
  knockoutBracket?: KnockoutBracket;
  plateBracket?: KnockoutBracket;
}

export interface WalkoverOps {
  /** Current match list (read again after every write). */
  getMatches: () => Match[];
  /** Records the walkover through the forfeit command; false when the command refused it. */
  forfeit: (match: Match, winnerId: string) => boolean;
  /** Persists matches whose teams changed (slot teams written onto the match records). */
  saveMatches: (matches: Match[]) => void;
}

/**
 * After a result fills a later slot, a team that withdrew while waiting for an opponent (TBD) is
 * still in the bracket. Forfeit each such match to the remaining team and advance it, repeating
 * until no walkover is left (a walkover can fill the next slot against another withdrawn team).
 * Returns the updated brackets (persist them) and the walkovers that were recorded.
 */
export function resolveWithdrawnWalkovers(
  brackets: WalkoverBrackets,
  withdrawnPairIds: ReadonlySet<string>,
  ops: WalkoverOps
): WalkoverBrackets & { walkovers: WithdrawnWalkover[] } {
  const result: WalkoverBrackets = { ...brackets };
  const walkovers: WithdrawnWalkover[] = [];
  if (withdrawnPairIds.size === 0) return { ...result, walkovers };

  (['knockoutBracket', 'plateBracket'] as const).forEach((key) => {
    let bracket = result[key];
    if (!bracket || !Array.isArray(bracket.slots)) return;
    const refused = new Set<string>();
    // Each walkover resolves one slot, so the slot count bounds the loop.
    for (let i = 0; i < bracket.slots.length; i++) {
      const next = findWithdrawnWalkover(bracket, ops.getMatches(), withdrawnPairIds, refused);
      if (!next) break;
      const current = ops.getMatches().find((match) => match.id === next.matchId);
      const overlaid = overlayBracketMatches(bracket, ops.getMatches()).find((match) => match.id === next.matchId);
      if (!current || !overlaid) break;
      if (current.pair1Id !== overlaid.pair1Id || current.pair2Id !== overlaid.pair2Id) {
        ops.saveMatches([overlaid]);
      }
      if (!ops.forfeit(overlaid, next.winnerId)) {
        refused.add(next.matchId);
        continue;
      }
      const advanced = advanceWinner(bracket, next.matchId, next.winnerId, next.loserId, overlayBracketMatches(bracket, ops.getMatches()));
      bracket = advanced.updatedBracket;
      ops.saveMatches(advanced.updatedMatches.filter((match) => match.id !== next.matchId));
      walkovers.push(next);
    }
    result[key] = bracket;
  });

  return { ...result, walkovers };
}
