import type { Pair } from '../types/pair';
import type { RegistrationRequest, TeamRegistrationRequest } from '../types/registrationRequest';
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
