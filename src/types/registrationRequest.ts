import type { PaymentStatus, SkillLevel } from './pair';

export type RegistrationRequestType = 'team_registration' | 'check_in' | 'solo_registration' | 'partner_interest';
export type RegistrationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface RegistrationRequestContact {
  name: string;
  email?: string;
  phone?: string;
}

export interface RegistrationRequestPlayer {
  name: string;
  email?: string;
  phone?: string;
}

interface BaseRegistrationRequest {
  id: string;
  tournamentId: string;
  type: RegistrationRequestType;
  status: RegistrationRequestStatus;
  requester: RegistrationRequestContact;
  note?: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  rejectionReason?: string;
}

export interface TeamRegistrationRequest extends BaseRegistrationRequest {
  type: 'team_registration';
  teamName: string;
  player1: RegistrationRequestPlayer;
  player2: RegistrationRequestPlayer;
  /** Legacy field: no longer collected by the public form. */
  skillLevel?: SkillLevel;
  /** Self-reported by the registrant. May be absent on older requests. */
  paymentStatus?: PaymentStatus;
  /** Set by an organizer (editor+) once the money is confirmed. Never written by the registrant. */
  paymentConfirmed?: boolean;
}

export interface CheckInRegistrationRequest extends BaseRegistrationRequest {
  type: 'check_in';
  pairId: string;
  teamName: string;
}

/**
 * "I don't have a partner yet": one person entering a doubles category. Lifecycle:
 *   pending  -> new, not yet on the waiting list (organizer accepts, or auto-accept does)
 *   approved -> on the waiting list ("looking for a partner"), no `pairedPairId`
 *   approved + pairedPairId -> paired into a team
 *   rejected -> removed from the waiting list (reason in `rejectionReason`)
 * `teamName` is the player's name (the database rules require it on every request).
 */
export interface SoloRegistrationRequest extends BaseRegistrationRequest {
  type: 'solo_registration';
  teamName: string;
  player1: RegistrationRequestPlayer;
  paymentStatus?: PaymentStatus;
  /** Set by an organizer (editor+) once the money is confirmed. Never written by the registrant. */
  paymentConfirmed?: boolean;
  /** True only when the player ticked "Show my first name and category publicly". */
  publicConsent: boolean;
  /** Optional short public note ("intermediate, evenings"). Only published with consent. */
  publicNote?: string;
  /** Effective category after an organizer move; the request itself stays under `tournamentId`. */
  categoryId?: string;
  /** Pair created from this request (set together with status approved). */
  pairedPairId?: string;
}

/** A visitor asks to team up with a listed solo player. `teamName` is the requester's name. */
export interface PartnerInterestRequest extends BaseRegistrationRequest {
  type: 'partner_interest';
  teamName: string;
  targetSoloId: string;
  paymentStatus?: PaymentStatus;
  /** Set by an organizer (editor+) once the money is confirmed. Never written by the registrant. */
  paymentConfirmed?: boolean;
  /** Pair created when the organizer approved (set together with status approved). */
  pairedPairId?: string;
}

export type RegistrationRequest =
  | TeamRegistrationRequest
  | CheckInRegistrationRequest
  | SoloRegistrationRequest
  | PartnerInterestRequest;

/** Public solo form: Player 1 only. */
export interface SoloRegistrationRequestInput {
  tournamentId: string;
  player: TeamRegistrationPlayerInput;
  paymentStatus?: PaymentStatus;
  publicConsent?: boolean;
  publicNote?: string;
}

export interface PartnerInterestRequestInput {
  /** Category of the solo player being approached. */
  tournamentId: string;
  targetSoloId: string;
  requester: TeamRegistrationPlayerInput;
  paymentStatus?: PaymentStatus;
}

/** The only things ever published about a player looking for a partner. */
export interface PublicSeekingPartner {
  id: string;
  categoryId: string;
  firstName: string;
  note?: string;
}

/** One partner as typed on the public form. Every field is mandatory. */
export interface TeamRegistrationPlayerInput {
  name: string;
  /** Swedish mobile number as typed; validated and normalised to E.164 by the store. */
  whatsapp: string;
  email: string;
}

/**
 * Public team registration. The team name is generated ("Player 1 / Player 2");
 * requester = Player 1 (name, normalised WhatsApp, email). Both partners' contact
 * details are mandatory and must differ from each other.
 */
export interface TeamRegistrationRequestInput {
  /** The category tournament the team enters. */
  tournamentId: string;
  player1: TeamRegistrationPlayerInput;
  player2: TeamRegistrationPlayerInput;
  paymentStatus?: PaymentStatus;
}

export interface CheckInRegistrationRequestInput {
  tournamentId: string;
  pairId: string;
  teamName: string;
  requester: RegistrationRequestContact;
  note?: string;
}

export interface PublicRegistrationRequestSummary {
  id: string;
  tournamentId: string;
  type: RegistrationRequestType;
  status: RegistrationRequestStatus;
  teamName: string;
  pairId?: string;
  skillLevel?: SkillLevel;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export function publicRegistrationRequestSummary(
  request: RegistrationRequest
): PublicRegistrationRequestSummary {
  return {
    id: request.id,
    tournamentId: request.tournamentId,
    type: request.type,
    status: request.status,
    teamName: request.teamName,
    ...(request.type === 'check_in' ? { pairId: request.pairId } : {}),
    ...(request.type === 'team_registration' && request.skillLevel ? { skillLevel: request.skillLevel } : {}),
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    ...(request.resolvedAt ? { resolvedAt: request.resolvedAt } : {}),
  };
}
