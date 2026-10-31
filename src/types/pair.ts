import { Player } from './player';

export type SkillLevel = 'beginner' | 'intermediate' | 'advanced';

/** Self-reported by the registrant; an organizer confirms via `paymentConfirmed`. Never public. */
export type PaymentStatus = 'paid' | 'unpaid';

export interface Pair {
  id: string;
  teamName: string;
  player1: Player;
  player2: Player;
  seeding?: number;
  skillLevel?: SkillLevel;
  /** Registration fee status (organizer-only; stripped from public snapshots). */
  paymentStatus?: PaymentStatus;
  /** True once an organizer has confirmed the payment (paid only). */
  paymentConfirmed?: boolean;
  tournamentId: string;
  /**
   * Category the registrant originally asked for, set only when an organizer approved or
   * moved the team into a different category (audit trail). Organizer-only.
   */
  requestedCategoryId?: string;
  /** True when an organizer paired two players who registered alone ("looking for a partner"). Organizer-only. */
  pairedFromSolo?: boolean;
  isActive: boolean;
  checkedIn?: boolean;
  checkedInAt?: string;
  withdrawnAt?: string;
  /** Public snapshot only: the team withdrew (the date and reason stay organizer-only). */
  withdrawn?: boolean;
  withdrawalReason?: string;
  createdAt: string;
}
