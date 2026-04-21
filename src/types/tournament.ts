import { KnockoutBracket } from './knockout';
import { CategoryConfig } from './category';

export type TournamentStatus = 'setup' | 'registration' | 'group_stage' | 'knockout' | 'completed';
export type DeuceRule = 'standard' | 'no_deuce';
export type KnockoutFormat = 'bracket' | 'round_robin_points';
export type TournamentType = 'random_partner' | 'partner_of_choice' | 'balanced_partner' | string;

export const TOURNAMENT_TYPES: { value: TournamentType; label: string; emoji: string; description: string }[] = [
  { value: 'random_partner', label: 'Random Partner', emoji: '🎲', description: 'Partners are randomly assigned to each player' },
  { value: 'partner_of_choice', label: 'Partner of Choice', emoji: '🤝', description: 'Players choose their own partner' },
  { value: 'balanced_partner', label: 'Balanced Partner', emoji: '⚖️', description: 'Partners assigned to balance skill levels' },
];

export interface TournamentSettings {
  pointsPerSet: number;
  numberOfSets: number;
  deuceRule: DeuceRule;
  pairsAdvancingPerGroup: number;
  thirdPlacePlayoff: boolean;
  numberOfGroups?: number; // 0 or undefined = auto
  killGamePoints?: number; // Points to win the kill game (3rd set tiebreaker), default 3
  knockoutFormat?: KnockoutFormat; // 'bracket' (4-court) or 'round_robin_points' (3-court)
}

export interface Tournament {
  id: string;
  name: string;
  date: string;
  venue: string;
  numberOfCourts: number;
  tournamentType?: TournamentType;
  status: TournamentStatus;
  settings: TournamentSettings;
  knockoutBracket?: KnockoutBracket;
  createdAt: string;
  updatedAt: string;

  // ── Tourny Style (categories) ──
  tournyStyleEnabled?: boolean;             // true when categories are active
  tournyStyleCategories?: CategoryConfig[]; // which categories (parent only)
  parentTournamentId?: string;              // set on child sub-tournaments
  childTournamentIds?: string[];            // set on parent, lists child IDs
  categoryId?: string;                      // e.g. "beginner-mens_doubles" (child only)
  categoryLabel?: string;                   // e.g. "Beginner Men's Doubles" (child only)
}
