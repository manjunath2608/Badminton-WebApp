import type { PaymentStatus, SkillLevel } from './pair';

export type RegistrationRequestType = 'team_registration' | 'check_in';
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
}

export interface CheckInRegistrationRequest extends BaseRegistrationRequest {
  type: 'check_in';
  pairId: string;
  teamName: string;
}

export type RegistrationRequest = TeamRegistrationRequest | CheckInRegistrationRequest;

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
