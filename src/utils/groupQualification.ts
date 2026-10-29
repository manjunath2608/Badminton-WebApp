import type { GroupStanding, Tournament } from '../types';
import { getPlateGenerationSettings, getPlateLabel, isPlateViable, splitKnockoutQualifiers } from './plateBracket';

export type QualificationStatus = 'main' | 'plate' | 'eliminated';

/** "Silver" → "Silver bracket"; a name that already says bracket ("3rdPlace-Bracket") is left as is. */
export function plateBracketName(label: string): string {
  return /bracket$/i.test(label.trim()) ? label.trim() : `${label.trim()} bracket`;
}

export interface QualificationBadge {
  status: QualificationStatus;
  /** 'Qualified (main)', '{plateLabel} bracket' or 'Eliminated'. */
  label: string;
}

type TiedStanding = GroupStanding & { tieUnresolved?: boolean; tiedWithRank?: number };

export interface QualificationOptions {
  wildcardAdvancers?: number;
  qualifiedTeamsCount?: number;
  excludePairIds?: Iterable<string>;
  placementPlayoffType?: 'bracket' | 'direct_rank_matches';
}

/** Badge for every pair, derived with the same split the knockout generator uses. */
export function getQualificationBadges(
  tournament: Pick<Tournament, 'format' | 'settings'>,
  standingsByGroup: Map<string, GroupStanding[]>,
  groupNames: string[],
  advancingPerGroup: number,
  options: QualificationOptions = {}
): Map<string, QualificationBadge> {
  const plate = getPlateGenerationSettings(tournament);
  const split = splitKnockoutQualifiers(standingsByGroup, groupNames, advancingPerGroup, {
    wildcardAdvancers: options.wildcardAdvancers,
    qualifiedTeamsCount: options.qualifiedTeamsCount,
    plateMaxRank: plate.enabled ? plate.maxRank : undefined,
    excludePairIds: options.excludePairIds,
  });
  const badges = new Map<string, QualificationBadge>();
  standingsByGroup.forEach((standings) => standings.forEach((s) => {
    badges.set(s.pairId, { status: 'eliminated', label: 'Eliminated' });
  }));
  const plateViable = plate.enabled && isPlateViable(split, groupNames, options.placementPlayoffType);
  const plateLabel = getPlateLabel(tournament);
  if (plateViable) {
    split.plateQualifiers.forEach((q) => badges.set(q.pairId, { status: 'plate', label: plateBracketName(plateLabel) }));
  }
  split.mainQualifiers.forEach((q) => badges.set(q.pairId, { status: 'main', label: 'Qualified (main)' }));
  return badges;
}

export interface CutLineTie {
  groupName: string;
  /** First group rank of the tie. */
  rank: number;
  teamNames: string[];
  /** Which boundary the tie straddles. */
  cut: 'main' | 'plate';
}

/**
 * Unresolved ties (still level after every tiebreak) whose members fall on different sides of
 * the main cut (rank <= advancing) or of the plate cut (rank <= plateMaxRank). The organizer must
 * decide these manually (e.g. a play-off) before generating the knockout.
 */
export function getCutLineTies(
  standingsByGroup: Map<string, GroupStanding[]>,
  advancingPerGroup: number,
  plateMaxRank?: number
): CutLineTie[] {
  const out: CutLineTie[] = [];
  standingsByGroup.forEach((standings, groupName) => {
    const seen = new Set<number>();
    (standings as TiedStanding[]).forEach((row) => {
      if (!row.tieUnresolved || !row.tiedWithRank || seen.has(row.tiedWithRank)) return;
      seen.add(row.tiedWithRank);
      const members = (standings as TiedStanding[]).filter((r) => r.tieUnresolved && r.tiedWithRank === row.tiedWithRank);
      const first = row.tiedWithRank;
      const last = first + members.length - 1;
      const entry = { groupName, rank: first, teamNames: members.map((m) => m.teamName) };
      if (first <= advancingPerGroup && last > advancingPerGroup) out.push({ ...entry, cut: 'main' });
      else if (plateMaxRank && first <= plateMaxRank && last > plateMaxRank) out.push({ ...entry, cut: 'plate' });
    });
  });
  return out;
}
