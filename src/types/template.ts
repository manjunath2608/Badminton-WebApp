import { TournamentSettings } from './tournament';

export interface TournamentTemplate {
  id: string;
  name: string;
  description: string;
  isBuiltIn: boolean;
  settings: TournamentSettings;
  numberOfCourts: number;
  icon: string;
  createdAt: string;
}
