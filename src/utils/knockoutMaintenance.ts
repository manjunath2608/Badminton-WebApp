import { BracketSlot, KnockoutBracket, Match, MatchScore } from '../types';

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
