export type TournamentStatus = 'setup' | 'registration' | 'group_stage' | 'knockout' | 'completed';
export type DeuceRule = 'standard' | 'no_deuce';

export interface TournamentSettings {
  pointsPerSet: number;
  numberOfSets: number;
  deuceRule: DeuceRule;
  pairsAdvancingPerGroup: number;
  thirdPlacePlayoff: boolean;
  numberOfGroups?: number; // 0 or undefined = auto
}

export interface Tournament {
  id: string;
  name: string;
  date: string;
  venue: string;
  numberOfCourts: number;
  status: TournamentStatus;
  settings: TournamentSettings;
  createdAt: string;
  updatedAt: string;
}
