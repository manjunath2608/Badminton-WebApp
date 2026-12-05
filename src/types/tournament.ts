import { KnockoutBracket } from './knockout';
import { CategoryConfig } from './category';

export type TournamentStatus = 'setup' | 'registration' | 'group_stage' | 'knockout' | 'completed';
export type DeuceRule = 'standard' | 'no_deuce';
export type KnockoutFormat = 'bracket' | 'round_robin_points';
export type TournamentType = 'random_partner' | 'partner_of_choice' | 'balanced_partner' | string;

// ── Event mode (Shuttle Smashers casual vs. Tourny Style multi-category) ──
export type EventMode = 'shuttle_smashers' | 'tourny_style';

// ── Tournament play format (Tourny-style picker) ──
// 'pool_to_bracket' is the legacy default — pool play (groups) → single-elim knockout.
export type TournamentFormat =
  | 'round_robin'                  // pool play only, no playoffs
  | 'pool_to_bracket'              // pool play → single-elim bracket (current default)
  | 'pool_to_round_robin_playoff'  // pool play → round-robin playoffs
  | 'single_elimination'           // straight bracket, no pools
  | 'double_elimination'           // two-loss elimination bracket
  | 'swiss_ladder'                 // Swiss rounds with strength-of-schedule tiebreakers
  | 'custom';                      // manual configuration

export const FORMAT_META: Record<TournamentFormat, { label: string; description: string; available: boolean; recommended?: boolean; unavailableReason?: string }> = {
  pool_to_bracket: {
    label: 'Pool Play → Bracket',
    description: 'Teams play round-robin in groups, top finishers advance to a single-elimination bracket.',
    available: true,
    recommended: true,
  },
  round_robin: {
    label: 'Round Robin',
    description: 'Teams compete in pools and are ranked by results — no playoffs.',
    available: true,
  },
  pool_to_round_robin_playoff: {
    label: 'Pool Play → Round-Robin Playoffs',
    description: 'Top finishers from groups play each other again. Highest points wins.',
    available: true,
  },
  single_elimination: {
    label: 'Single Elimination',
    description: 'Straight knockout bracket — lose once and you are out.',
    available: true,
  },
  double_elimination: {
    label: 'Double Elimination',
    description: 'Lose twice before being eliminated. The bracket engine exists, but the full event flow is not ready yet.',
    available: false,
    unavailableReason: 'Not exposed: bracket UI, scoring flow, and placement rules still need full product integration.',
  },
  swiss_ladder: {
    label: 'Swiss Ladder',
    description: 'Teams play opponents with similar records each round. The pairing engine exists, but the full event flow is not ready yet.',
    available: false,
    unavailableReason: 'Not exposed: round generation, standings, and event-day workflow still need full product integration.',
  },
  custom: {
    label: 'Custom',
    description: 'Manual format builder for bespoke events.',
    available: false,
    unavailableReason: 'Manual format setup is not productized yet.',
  },
};

export const SELECTABLE_TOURNAMENT_FORMATS = [
  'pool_to_bracket',
  'round_robin',
  'single_elimination',
] as const satisfies readonly TournamentFormat[];

export function isSelectableTournamentFormat(format: TournamentFormat | undefined): boolean {
  return !!format && (SELECTABLE_TOURNAMENT_FORMATS as readonly TournamentFormat[]).includes(format);
}

export const TOURNAMENT_TYPES: { value: TournamentType; label: string; emoji: string; description: string }[] = [
  { value: 'random_partner', label: 'Random Partner', emoji: '🎲', description: 'Partners are randomly assigned to each player' },
  { value: 'partner_of_choice', label: 'Partner of Choice', emoji: '🤝', description: 'Players choose their own partner' },
  { value: 'balanced_partner', label: 'Balanced Partner', emoji: '⚖️', description: 'Partners assigned to balance skill levels' },
];

export interface TournamentSettings {
  pointsPerSet: number;
  numberOfSets: number;
  deuceRule: DeuceRule;
  deuceCap?: number;
  allowMatchDraws?: boolean;
  pairsAdvancingPerGroup: number;
  wildcardAdvancers?: number;
  qualifiedTeamsCount?: number;
  placementPlayoffType?: 'bracket' | 'direct_rank_matches';
  thirdPlacePlayoff: boolean;
  numberOfGroups?: number; // 0 or undefined = auto
  killGamePoints?: number; // Points to win the kill game (3rd set tiebreaker), default 3. Only meaningful when numberOfSets === 2 and draws are off.
  /**
   * Engine-only marker, set by normalizeScoringSettings(): this is the "2 games + kill game" format
   * (numberOfSets 3 in the engine, set 3 = kill game). It is DERIVED and must never be stored or synced:
   * a stored numberOfSets 3 + killGamePoints is a stale leftover and is a plain best of 3.
   */
  killGameFormat?: boolean;
  knockoutFormat?: KnockoutFormat; // 'bracket' (4-court) or 'round_robin_points' (3-court)
  knockoutSettings?: {
    pointsPerSet: number;
    numberOfSets: number;
    deuceRule: DeuceRule;
    deuceCap?: number;
    killGamePoints?: number;
    /** pool_to_bracket only: teams that miss the main knockout play their own Plate knockout. Default false. */
    plateEnabled?: boolean;
    /** Display name of the consolation bracket. Default 'Plate'. */
    plateLabel?: string;
    /** Highest in-group finishing rank allowed into the Plate (e.g. 4 = only 3rd/4th when 2 advance). Default: every non-qualifier. */
    plateMaxRank?: number;
    /** Play a third-place match inside the Plate. Default true (mirrors the main bracket). */
    plateThirdPlacePlayoff?: boolean;
    /**
     * The Plate winner is the event's 3rd place: the podium is final winner, final loser, Plate winner,
     * and neither bracket plays a third-place match. Default false.
     */
    plateWinnerTakesThird?: boolean;
  };
}

/** One block of organizer-written rules: a paragraph or a bullet list. */
export type RulesBlock = { type: 'p'; text: string } | { type: 'ul'; items: string[] };

/** A headed group of rules blocks, shown in reading order. */
export interface RulesSection {
  heading: string;
  blocks: RulesBlock[];
}

/** Public registration page content, stored on the root (event) tournament. */
export interface RegistrationInfo {
  title?: string;             // defaults to the tournament name
  welcomeText?: string;
  venueOverride?: string;     // defaults to tournament.venue
  dateText?: string;         // free text; defaults to dates derived from startsAt/endsAt/date
  entryFeePerTeam?: number;   // SEK per team; default 300
  categoryFees?: Record<string, number>; // per-category fee override keyed by category tournament id
  howToPay?: string;          // free text (e.g. Swish instructions); empty = not shared yet
  /** undefined = show default bullets. Present array = organizer's own list (blank entries ignored; [''] = none). */
  extraRules?: string[];
  /** undefined = show the default Format & rules text. A present array (even empty) is the organizer's own text. */
  rulesSections?: RulesSection[];
}

export interface Tournament {
  id: string;
  name: string;
  date: string;                 // back-compat (date only, e.g. "2026-04-26")
  startsAt?: string;            // ISO timestamp (date+time) — preferred
  endsAt?: string;              // ISO timestamp (date+time) — optional
  registrationOpensAt?: string;     // ISO instant — public registration opens (optional; entered in Europe/Stockholm)
  registrationDeadlineAt?: string;  // ISO instant — public registration closes (optional; '' = cleared)
  /** Organizer clients add incoming public team registrations automatically. Default ON (undefined = on). */
  autoAcceptRegistrations?: boolean;
  /** Organizer-editable content of the public registration page (public by design; never personal data). */
  registrationInfo?: RegistrationInfo;
  venue: string;
  venueLat?: number;            // optional geocoded latitude (from OSM Nominatim)
  venueLon?: number;            // optional geocoded longitude
  numberOfCourts: number;
  tournamentType?: TournamentType;
  status: TournamentStatus;
  settings: TournamentSettings;
  knockoutBracket?: KnockoutBracket;
  /** Complete fixture list when a live draw hands off to the final pool. */
  finalPoolMatchIds?: string[];
  /** Consolation (Plate) knockout for non-qualifiers; only present when plateEnabled and >= 2 teams. */
  plateBracket?: KnockoutBracket;
  createdAt: string;
  updatedAt: string;

  // ── Event mode (v7.3+) ──
  eventMode?: EventMode;        // 'shuttle_smashers' (casual) | 'tourny_style' (multi-cat)
  format?: TournamentFormat;    // chosen play format

  // ── Tourny Style (categories) ──
  tournyStyleEnabled?: boolean;             // derived: eventMode === 'tourny_style' && categories has active
  tournyStyleCategories?: CategoryConfig[]; // user-named categories (parent only)
  parentTournamentId?: string;              // set on child sub-tournaments
  childTournamentIds?: string[];            // set on parent, lists child IDs
  categoryId?: string;                      // child-only — references parent's category id
  categoryLabel?: string;                   // child-only — display label
}

/** Convenience: derive eventMode from a tournament that may predate the field. */
export function getEventMode(t: Tournament): EventMode {
  if (t.eventMode) return t.eventMode;
  return t.tournyStyleEnabled ? 'tourny_style' : 'shuttle_smashers';
}
