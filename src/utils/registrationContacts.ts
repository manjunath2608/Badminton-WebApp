import type { Pair } from '../types/pair';
import type {
  PartnerInterestRequest,
  RegistrationRequest,
  SoloRegistrationRequest,
  TeamRegistrationRequest,
} from '../types/registrationRequest';
import { normalizeEmail } from './email';
import { normalizeSwedishMobile } from './swedishPhone';

export interface ContactKeys {
  phones: string[];
  emails: string[];
}

/** Comparable key for a phone: E.164 when it is a valid Swedish mobile, else bare digits. */
export function phoneKey(raw: string | undefined | null): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  const normalized = normalizeSwedishMobile(value);
  return normalized.ok ? normalized.e164 : value.replace(/\D/g, '');
}

function collect(phones: Array<string | undefined>, emails: Array<string | undefined>): ContactKeys {
  return {
    phones: Array.from(new Set(phones.map(phoneKey).filter(Boolean))),
    emails: Array.from(new Set(emails.map((email) => normalizeEmail(email)).filter(Boolean))),
  };
}

export function teamRequestContacts(request: TeamRegistrationRequest): ContactKeys {
  return collect(
    [request.requester.phone, request.player1.phone, request.player2.phone],
    [request.requester.email, request.player1.email, request.player2.email]
  );
}

export function pairContacts(pair: Pair): ContactKeys {
  return collect([pair.player1.phone, pair.player2.phone], [pair.player1.email, pair.player2.email]);
}

export function requestIsTeamRegistration(request: RegistrationRequest): request is TeamRegistrationRequest {
  return request.type === 'team_registration';
}

/** Which contact (if any) the candidate shares with the existing keys. */
export function sharedContact(candidate: ContactKeys, existing: ContactKeys): 'phone' | 'email' | null {
  if (candidate.phones.some((phone) => existing.phones.includes(phone))) return 'phone';
  if (candidate.emails.some((email) => existing.emails.includes(email))) return 'email';
  return null;
}

export const DUPLICATE_CONTACT_MESSAGE = {
  phone: 'This WhatsApp number is already registered in this category.',
  email: 'This email address is already registered in this category.',
} as const;

export function requestIsSolo(request: RegistrationRequest): request is SoloRegistrationRequest {
  return request.type === 'solo_registration';
}

export function requestIsPartnerInterest(request: RegistrationRequest): request is PartnerInterestRequest {
  return request.type === 'partner_interest';
}

/** Contact keys of the one person behind a solo request or a partner-interest request. */
export function personRequestContacts(request: SoloRegistrationRequest | PartnerInterestRequest): ContactKeys {
  const own = request.type === 'solo_registration' ? request.player1 : undefined;
  return collect(
    [request.requester.phone, own?.phone],
    [request.requester.email, own?.email]
  );
}

/** Category a solo player currently belongs to (an organizer move overrides the original). */
export function soloCategoryId(request: SoloRegistrationRequest): string {
  return request.categoryId || request.tournamentId;
}

/** A solo request that is still waiting for a partner (listed or about to be). */
export function isUnpairedSolo(request: RegistrationRequest): request is SoloRegistrationRequest {
  return request.type === 'solo_registration'
    && (request.status === 'pending' || request.status === 'approved')
    && !request.pairedPairId;
}

/** Short, human-readable reference for a submitted request (first part of its id). */
export function requestReference(id: string): string {
  return id.replace(/-/g, '').slice(0, 8).toUpperCase();
}
