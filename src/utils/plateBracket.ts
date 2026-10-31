/**
 * Plate bracket (consolation knockout) engine.
 *
 * pool_to_bracket events can enable `settings.knockoutSettings.plateEnabled`. Teams that do NOT
 * qualify for the main knockout (e.g. 3rd/4th of each group when 2 advance) then play their own
 * single-elimination knockout, the "Plate", with the same mechanics as the main bracket (byes,
 * seeding by group finishing rank then performance, same-group separation, optional third-place match).
 *
 * Design: the Plate is a second, fully independent `KnockoutBracket` stored at
 * `tournament.plateBracket`. Its matches reuse the normal knockout stages
 * (round_of_16 ... final, third_place) and are tagged `match.bracket === 'plate'`
 * (absent = main). Slot identity is `${stage}:${position}` *within a bracket*, so every existing
 * bracket helper (advanceWinner, resetBracketProgressFromSlot, getLockedDependentBracketSlot,
 * getBracketPlacementStatus) is reused unchanged; isolation is achieved by always passing the
 * bracket that owns the match. Use the `*ForMatch` helpers below which do that lookup for you.
 *
 * With plateEnabled off (the default) nothing here changes behaviour: generateKnockoutStage
 * returns exactly what generateKnockoutBracket returns.
 */
import type {
  BracketSlot,
  GroupStanding,
  KnockoutBracket,
  Match,
  MatchBracket,
  Tournament,
} from '../types';
import {
  advanceWinner,
  generateKnockoutBracket,
  getBracketPlacementStatus,
  getLockedDependentBracketSlot,
  reconcileBracketWithMatches,
  type BracketGenerationOptions,
  type BracketPlacementStatus,
} from './algorithms/bracketGenerator';
import { resetBracketProgressFromSlot } from './knockoutMaintenance';
import { getQualifiedPairIds, type QualificationOptions } from './qualification';

export const DEFAULT_PLATE_LABEL = 'Plate';

// ─── settings helpers ──────────────────────────────────────────────────────────

/** True when the event is configured to run a Plate bracket (format/knockout-type aware). */
/** The Plate winner is the event's 3rd place (no third-place match in either bracket). */
export function plateWinnerTakesThird(tournament: Pick<Tournament, 'format' | 'settings'> | undefined | null): boolean {
  return isPlateEnabled(tournament) && tournament?.settings.knockoutSettings?.plateWinnerTakesThird === true;
}

export function isPlateEnabled(tournament: Pick<Tournament, 'format' | 'settings'> | undefined | null): boolean {
  if (!tournament) return false;
  if (tournament.settings?.knockoutSettings?.plateEnabled !== true) return false;
  if (tournament.format && tournament.format !== 'pool_to_bracket') return false;
  if (tournament.settings.knockoutFormat === 'round_robin_points') return false;
  return true;
}

/** Display label for the consolation bracket ('Plate' unless customised). */
export function getPlateLabel(tournament: Pick<Tournament, 'settings'> | undefined | null): string {
  const label = tournament?.settings?.knockoutSettings?.plateLabel?.trim();
  return label || DEFAULT_PLATE_LABEL;
}

export function getMatchBracket(match: Pick<Match, 'bracket'>): MatchBracket {
  return match.bracket === 'plate' ? 'plate' : 'main';
}

export function isPlateMatch(match: Pick<Match, 'bracket'>): boolean {
  return match.bracket === 'plate';
}

export interface PlateGenerationSettings {
  enabled: boolean;
  /** Highest in-group finishing rank allowed in the plate (undefined = every non-qualifier). */
  maxRank?: number;
  thirdPlacePlayoff?: boolean;
  /**
   * The Plate winner is the event's 3rd place, so the main bracket plays no third-place match, but only
   * when a Plate bracket actually exists: without one (not viable) the main bracket keeps its match.
   */
  winnerTakesThird?: boolean;
}

/** Plate generation settings derived from a tournament (feed to generateKnockoutStage `plate`). */
export function getPlateGenerationSettings(tournament: Pick<Tournament, 'format' | 'settings'>): PlateGenerationSettings {
  const ks = tournament.settings.knockoutSettings;
  return {
    enabled: isPlateEnabled(tournament),
    ...(ks?.plateMaxRank && ks.plateMaxRank > 0 ? { maxRank: Math.floor(ks.plateMaxRank) } : {}),
    thirdPlacePlayoff: ks?.plateThirdPlacePlayoff !== false && !plateWinnerTakesThird(tournament),
    ...(plateWinnerTakesThird(tournament) ? { winnerTakesThird: true } : {}),
  };
}

// ─── qualification split ───────────────────────────────────────────────────────

export interface QualifierEntry {
  pairId: string;
  teamName: string;
  groupName: string;
  /** 1-based finishing position inside the group (after withdrawn teams are removed). */
  groupRank: number;
  /** Main only: qualified through wildcard / qualifiedTeamsCount rather than a group slot. */
  wildcard: boolean;
}

export interface QualificationSplitOptions extends QualificationOptions {
  /** Highest in-group rank allowed into the plate, e.g. 4 = only 3rd/4th place when 2 advance. */
  plateMaxRank?: number;
  /** Teams (e.g. withdrawn) removed from both lists; ranks of the remaining teams close up. */
  excludePairIds?: Iterable<string>;
}

export interface QualificationSplit {
  /**
   * Teams entering the main knockout, tier by tier in group order (same as getQualifiedPairIds).
   * The bracket generator re-orders each tier by performance, so this is not the seed order.
   */
  mainQualifiers: QualifierEntry[];
  /** Non-qualifiers eligible for the plate, ordered by group rank then group order. */
  plateQualifiers: QualifierEntry[];
  /**
   * Plate teams as per-group standings re-ranked from 1, ready to feed straight into
   * generateKnockoutBracket (which seeds by position within group).
   */
  plateStandingsByGroup: Map<string, GroupStanding[]>;
}

/**
 * Pure split of group standings into main-knockout qualifiers and plate qualifiers.
 * Handles uneven groups, wildcards (a wildcard is main, never plate), withdrawn/excluded teams
 * and an optional rank cap for the plate. Does NOT apply the min-size / min-groups rules; see
 * generatePlateBracket for those.
 */
export function splitKnockoutQualifiers(
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  pairsAdvancingPerGroup: number,
  options: QualificationSplitOptions = {}
): QualificationSplit {
  const excluded = new Set(options.excludePairIds ? Array.from(options.excludePairIds) : []);
  const cleaned = excluded.size === 0
    ? standingsByGroup
    : new Map(
        [...standingsByGroup.entries()].map(([name, standings]) => [
          name,
          standings.filter((s) => !excluded.has(s.pairId)),
        ])
      );

  const qualOptions: QualificationOptions = {
    wildcardAdvancers: options.wildcardAdvancers,
    qualifiedTeamsCount: options.qualifiedTeamsCount,
  };
  const baseIds = new Set(getQualifiedPairIds(cleaned, groupNames, pairsAdvancingPerGroup));
  const mainIds = getQualifiedPairIds(cleaned, groupNames, pairsAdvancingPerGroup, qualOptions);
  const mainSet = new Set(mainIds);

  const entryOf = new Map<string, QualifierEntry>();
  groupNames.forEach((groupName) => {
    (cleaned.get(groupName) || []).forEach((standing, idx) => {
      entryOf.set(standing.pairId, {
        pairId: standing.pairId,
        teamName: standing.teamName,
        groupName,
        groupRank: idx + 1,
        wildcard: mainSet.has(standing.pairId) && !baseIds.has(standing.pairId),
      });
    });
  });

  const mainQualifiers = mainIds
    .map((id) => entryOf.get(id))
    .filter((entry): entry is QualifierEntry => !!entry);

  const maxRank = options.plateMaxRank && options.plateMaxRank > 0 ? options.plateMaxRank : Infinity;
  const plateQualifiers: QualifierEntry[] = [];
  const plateStandingsByGroup = new Map<string, GroupStanding[]>();
  const groupOrder = new Map(groupNames.map((name, idx) => [name, idx]));

  groupNames.forEach((groupName) => {
    const rows = (cleaned.get(groupName) || [])
      .filter((standing, idx) => !mainSet.has(standing.pairId) && idx + 1 <= maxRank);
    if (rows.length === 0) return;
    plateStandingsByGroup.set(
      groupName,
      rows.map((standing, idx) => ({ ...standing, rank: idx + 1, qualified: true }))
    );
    rows.forEach((standing) => {
      const entry = entryOf.get(standing.pairId);
      if (entry) plateQualifiers.push(entry);
    });
  });

  plateQualifiers.sort(
    (a, b) => a.groupRank - b.groupRank || (groupOrder.get(a.groupName) ?? 0) - (groupOrder.get(b.groupName) ?? 0)
  );

  return { mainQualifiers, plateQualifiers, plateStandingsByGroup };
}

// ─── generation ────────────────────────────────────────────────────────────────

/** Single definition of "a plate bracket can be built": 2+ groups, a bracket (not rank matches) and 2+ plate teams. */
export function isPlateViable(
  split: Pick<QualificationSplit, 'plateQualifiers'>,
  groupNames: string[],
  placementPlayoffType?: 'bracket' | 'direct_rank_matches'
): boolean {
  return groupNames.length >= 2 && placementPlayoffType !== 'direct_rank_matches' && split.plateQualifiers.length >= 2;
}

export interface PlateBracketOptions {
  /** Highest in-group finishing rank allowed into the plate. */
  maxRank?: number;
  thirdPlacePlayoff?: boolean;
  /** Withdrawn / excluded teams (normally already removed from the standings). */
  excludePairIds?: Iterable<string>;
}

export interface PlateBracketResult {
  bracket?: KnockoutBracket;
  matches: Match[];
  split: QualificationSplit;
}

/**
 * Generate only the plate bracket. Returns no bracket (matches = []) when:
 * - fewer than 2 groups (a single pool has no "lower path"),
 * - placementPlayoffType is 'direct_rank_matches',
 * - fewer than 2 plate teams (2 teams = a lone final, 3 = one bye).
 * Plate matches are tagged `bracket: 'plate'`; byes are `isBye` like in the main bracket.
 */
export function generatePlateBracket(
  tournamentId: string,
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  pairsAdvancingPerGroup: number,
  mainOptions: BracketGenerationOptions = {},
  plateOptions: PlateBracketOptions = {}
): PlateBracketResult {
  const split = splitKnockoutQualifiers(standingsByGroup, groupNames, pairsAdvancingPerGroup, {
    wildcardAdvancers: mainOptions.wildcardAdvancers,
    qualifiedTeamsCount: mainOptions.qualifiedTeamsCount,
    plateMaxRank: plateOptions.maxRank,
    excludePairIds: plateOptions.excludePairIds,
  });

  if (!isPlateViable(split, groupNames, mainOptions.placementPlayoffType)) return { matches: [], split };

  const plateGroupNames = groupNames.filter((name) => split.plateStandingsByGroup.has(name));
  const perGroupMax = Math.max(
    ...plateGroupNames.map((name) => split.plateStandingsByGroup.get(name)!.length)
  );

  // Every plate team takes a "group slot" (advancing = largest plate group), so the existing
  // generator seeds rank-1-of-plate for all groups first (best results first), then rank-2, etc.,
  // with byes for the top seeds and the same-group separation pass. No wildcards in the plate.
  const generated = generateKnockoutBracket(
    tournamentId,
    split.plateStandingsByGroup,
    plateGroupNames,
    plateOptions.thirdPlacePlayoff !== false,
    perGroupMax,
    {}
  );
  if (generated.matches.length === 0 || generated.bracket.slots.length === 0) {
    return { matches: [], split };
  }

  return {
    bracket: generated.bracket,
    matches: generated.matches.map((match) => ({ ...match, bracket: 'plate' as const })),
    split,
  };
}

export interface KnockoutStageResult {
  /** Main bracket (identical to generateKnockoutBracket's output). */
  bracket: KnockoutBracket;
  /** Main matches (no `bracket` field). */
  matches: Match[];
  /** Present only when the plate was enabled and viable. */
  plateBracket?: KnockoutBracket;
  /** Plate matches (`bracket: 'plate'`); empty when no plate. */
  plateMatches: Match[];
  /** matches + plateMatches: pass to addMatches(). */
  allMatches: Match[];
  split?: QualificationSplit;
}

export interface KnockoutStageOptions extends BracketGenerationOptions {
  plate?: PlateGenerationSettings & { excludePairIds?: Iterable<string> };
}

/**
 * Drop-in replacement for generateKnockoutBracket that also produces the plate when enabled.
 * Call it once when the group stage is complete (same gate as today:
 * getKnockoutStageGate(...).allowed). Persist `bracket` -> tournament.knockoutBracket,
 * `plateBracket` -> tournament.plateBracket and `allMatches` -> match store.
 */
export function generateKnockoutStage(
  tournamentId: string,
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  thirdPlacePlayoff: boolean,
  pairsAdvancingPerGroup: number = 2,
  options: KnockoutStageOptions = {}
): KnockoutStageResult {
  const { plate, ...mainOptions } = options;
  const plateTakesThird = !!plate?.enabled && !!plate.winnerTakesThird;
  let main = generateKnockoutBracket(
    tournamentId,
    standingsByGroup,
    groupNames,
    thirdPlacePlayoff && !plateTakesThird,
    pairsAdvancingPerGroup,
    mainOptions
  );
  if (!plate?.enabled || main.matches.length === 0) {
    return { ...main, plateMatches: [], allMatches: main.matches };
  }

  const generated = generatePlateBracket(
    tournamentId,
    standingsByGroup,
    groupNames,
    pairsAdvancingPerGroup,
    mainOptions,
    { maxRank: plate.maxRank, thirdPlacePlayoff: plate.thirdPlacePlayoff, excludePairIds: plate.excludePairIds }
  );
  if (plateTakesThird && thirdPlacePlayoff && !generated.bracket) {
    // No Plate to award 3rd place (fewer than 2 groups / 2 plate teams): the main bracket plays its own.
    main = generateKnockoutBracket(
      tournamentId,
      standingsByGroup,
      groupNames,
      true,
      pairsAdvancingPerGroup,
      mainOptions
    );
  }
  return {
    ...main,
    ...(generated.bracket ? { plateBracket: generated.bracket } : {}),
    plateMatches: generated.matches,
    allMatches: [...main.matches, ...generated.matches],
    split: generated.split,
  };
}

// ─── bracket lookup, routing, correction ──────────────────────────────────────

export interface BracketHandle {
  kind: MatchBracket;
  bracket: KnockoutBracket;
  slot: BracketSlot;
}

function slotsOf(bracket: KnockoutBracket | undefined): BracketSlot[] {
  return Array.isArray(bracket?.slots) ? bracket!.slots : [];
}

/** All brackets present on the tournament (main first). */
export function getTournamentBrackets(tournament: Tournament): Array<{ kind: MatchBracket; bracket: KnockoutBracket }> {
  const brackets: Array<{ kind: MatchBracket; bracket: KnockoutBracket }> = [];
  if (slotsOf(tournament.knockoutBracket).length > 0) brackets.push({ kind: 'main', bracket: tournament.knockoutBracket! });
  if (slotsOf(tournament.plateBracket).length > 0) brackets.push({ kind: 'plate', bracket: tournament.plateBracket! });
  return brackets;
}

/** Find which bracket (and slot) owns a match id. */
export function findBracketForMatch(tournament: Tournament, matchId: string): BracketHandle | undefined {
  for (const { kind, bracket } of getTournamentBrackets(tournament)) {
    const slot = bracket.slots.find((s) => s.matchId === matchId);
    if (slot) return { kind, bracket, slot };
  }
  return undefined;
}

/** Matches of one bracket with the slot's resolved teams overlaid (what the UI should render). */
export function getBracketMatches(bracket: KnockoutBracket | undefined, matches: Match[]): Match[] {
  if (!bracket) return [];
  const byId = new Map(matches.map((m) => [m.id, m]));
  // Slots are healed from the match records first, so a bracket copy that lost a winner (stale
  // phone overwrote it) still shows the right teams.
  return slotsOf(reconcileBracketWithMatches(bracket, matches))
    .map((slot) => {
      if (!slot.matchId) return null;
      const match = byId.get(slot.matchId);
      if (!match) return null;
      return { ...match, pair1Id: slot.pair1Id || match.pair1Id, pair2Id: slot.pair2Id || match.pair2Id };
    })
    .filter((m): m is Match => !!m);
}

export function getPlateMatches(tournament: Tournament, matches: Match[]): Match[] {
  return getBracketMatches(tournament.plateBracket, matches);
}

export function getMainBracketMatches(tournament: Tournament, matches: Match[]): Match[] {
  return getBracketMatches(tournament.knockoutBracket, matches);
}

export interface RoutedResult {
  kind: MatchBracket;
  /** Only the bracket that owns the match is returned (the other is untouched). */
  knockoutBracket?: KnockoutBracket;
  plateBracket?: KnockoutBracket;
  /** Full match list with the winner/loser written into the next slots' matches. */
  matches: Match[];
}

/**
 * Record a knockout result and advance winner (and loser for third_place) in the correct
 * bracket only. Returns null when the match belongs to neither bracket (e.g. a legacy match).
 * `matches` should be the tournament's match list; persist `result.matches` + the returned bracket.
 */
export function advanceMatchWinner(
  tournament: Tournament,
  matchId: string,
  winnerId: string,
  loserId: string,
  matches: Match[]
): RoutedResult | null {
  const handle = findBracketForMatch(tournament, matchId);
  if (!handle) return null;
  // Start from the healed bracket: another phone's result must survive this write.
  const base = reconcileBracketWithMatches(handle.bracket, matches);
  const { updatedBracket, updatedMatches } = advanceWinner(base, matchId, winnerId, loserId, matches);
  return {
    kind: handle.kind,
    matches: updatedMatches,
    ...(handle.kind === 'plate' ? { plateBracket: updatedBracket } : { knockoutBracket: updatedBracket }),
  };
}

export interface BracketResetResult {
  kind: MatchBracket;
  knockoutBracket?: KnockoutBracket;
  plateBracket?: KnockoutBracket;
  /** Reset matches of the owning bracket only. */
  matches: Match[];
  affectedMatchIds: string[];
}

/**
 * Correction: reset the owning bracket's path from a match onward (cleared scores/courts,
 * downstream slots emptied). Never crosses into the other bracket.
 */
export function resetBracketFromMatch(
  tournament: Tournament,
  matchId: string,
  matches: Match[]
): BracketResetResult | null {
  const handle = findBracketForMatch(tournament, matchId);
  if (!handle) return null;
  const bracket = reconcileBracketWithMatches(handle.bracket, matches);
  const slot = bracket.slots.find((s) => s.matchId === matchId) ?? handle.slot;
  const result = resetBracketProgressFromSlot(bracket, slot, getBracketMatches(bracket, matches));
  return {
    kind: handle.kind,
    matches: result.matches,
    affectedMatchIds: result.affectedMatchIds,
    ...(handle.kind === 'plate' ? { plateBracket: result.bracket } : { knockoutBracket: result.bracket }),
  };
}

/** Lock check per bracket: a later match in the same bracket that already has a result. */
export function getLockedDependentForMatch(
  tournament: Tournament,
  matchId: string,
  matches: Match[]
): BracketSlot | undefined {
  const handle = findBracketForMatch(tournament, matchId);
  if (!handle) return undefined;
  return getLockedDependentBracketSlot(handle.bracket, handle.slot, getBracketMatches(handle.bracket, matches));
}

/**
 * Healed copies of the tournament's brackets, only for the ones that differ from what is stored
 * (persist them with updateTournament). Null when every bracket already agrees with its matches.
 */
export function healTournamentBrackets(
  tournament: Tournament,
  matches: Match[]
): { knockoutBracket?: KnockoutBracket; plateBracket?: KnockoutBracket } | null {
  const own = matches.filter((m) => m.tournamentId === tournament.id);
  const result: { knockoutBracket?: KnockoutBracket; plateBracket?: KnockoutBracket } = {};
  getTournamentBrackets(tournament).forEach(({ kind, bracket }) => {
    const healed = reconcileBracketWithMatches(bracket, own);
    if (healed === bracket) return;
    if (kind === 'plate') result.plateBracket = healed;
    else result.knockoutBracket = healed;
  });
  return result.knockoutBracket || result.plateBracket ? result : null;
}

// ─── status / completion ───────────────────────────────────────────────────────

export interface KnockoutStageStatus {
  main: BracketPlacementStatus;
  plate?: BracketPlacementStatus;
  /** True only when the main bracket AND (if present) the plate are finished. */
  complete: boolean;
}

export function getKnockoutStageStatus(tournament: Tournament, matches: Match[]): KnockoutStageStatus {
  const main = getBracketPlacementStatus(tournament.knockoutBracket, getBracketMatches(tournament.knockoutBracket, matches));
  const hasPlate = slotsOf(tournament.plateBracket).length > 0;
  const plate = hasPlate
    ? getBracketPlacementStatus(tournament.plateBracket, getBracketMatches(tournament.plateBracket, matches))
    : undefined;
  return { main, ...(plate ? { plate } : {}), complete: main.complete && (!plate || plate.complete) };
}

/** True when there is no plate, or the plate bracket is fully finished. */
export function isPlateStageComplete(tournament: Tournament, matches: Match[]): boolean {
  return getKnockoutStageStatus(tournament, matches).plate?.complete ?? true;
}
