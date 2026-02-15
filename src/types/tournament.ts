import { KnockoutBracket } from './knockout';

export type TournamentStatus = 'setup' | 'registration' | 'group_stage' | 'knockout' | 'completed';
export type DeuceRule = 'standard' | 'no_deuce';
export type KnockoutFormat = 'bracket' | 'round_robin_points';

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
  status: TournamentStatus;
  settings: TournamentSettings;
  knockoutBracket?: KnockoutBracket;
  createdAt: string;
  updatedAt: string;
}
