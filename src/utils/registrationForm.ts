import { validateEmail } from './email';
import { normalizePlayerName } from './pairs';
import { normalizeSwedishMobile } from './swedishPhone';

/**
 * Field-level validation of the public team form. One implementation shared by the page (inline
 * errors) and the store (enforcement), so the two can never disagree.
 */

export type TeamFieldKey = 'p1Name' | 'p1Phone' | 'p1Email' | 'p2Name' | 'p2Phone' | 'p2Email';

export const TEAM_FIELD_ORDER: readonly TeamFieldKey[] = ['p1Name', 'p1Phone', 'p1Email', 'p2Name', 'p2Phone', 'p2Email'];

export interface TeamPlayerFields {
  name: string;
  whatsapp: string;
  email: string;
}

export interface ValidTeamPlayer {
  name: string;
  /** E.164 */
  phone: string;
  /** trimmed, lower-case */
  email: string;
}

export type TeamFieldErrors = Partial<Record<TeamFieldKey, string>>;

export interface TeamFieldsResult {
  errors: TeamFieldErrors;
  /** Present only when there are no errors. */
  valid?: { player1: ValidTeamPlayer; player2: ValidTeamPlayer };
}

export function cleanPlayerName(name: string | undefined | null): string {
  return (name ?? '').trim().replace(/\s+/g, ' ');
}

export function validateTeamFields(input: { player1: TeamPlayerFields; player2: TeamPlayerFields }): TeamFieldsResult {
  const errors: TeamFieldErrors = {};
  const names = [cleanPlayerName(input.player1?.name), cleanPlayerName(input.player2?.name)];
  if (!names[0]) errors.p1Name = 'Player 1 name is required';
  if (!names[1]) errors.p2Name = 'Player 2 name is required';
  if (names[0] && names[1] && normalizePlayerName(names[0]) === normalizePlayerName(names[1])) {
    errors.p2Name = 'Player 2 must be a different player';
  }

  const phones = [normalizeSwedishMobile(input.player1?.whatsapp), normalizeSwedishMobile(input.player2?.whatsapp)];
  if (!phones[0].ok) errors.p1Phone = phones[0].error;
  if (!phones[1].ok) errors.p2Phone = phones[1].error;
  if (phones[0].ok && phones[1].ok && phones[0].e164 === phones[1].e164) {
    errors.p2Phone = 'Use a different WhatsApp number than Player 1';
  }

  const emails = [validateEmail(input.player1?.email), validateEmail(input.player2?.email)];
  if (!emails[0].ok) errors.p1Email = emails[0].error;
  if (!emails[1].ok) errors.p2Email = emails[1].error;
  if (emails[0].ok && emails[1].ok && emails[0].email === emails[1].email) {
    errors.p2Email = 'Use a different email address than Player 1';
  }

  if (Object.keys(errors).length > 0) return { errors };
  const [phone1, phone2] = phones as Array<{ ok: true; e164: string }>;
  const [email1, email2] = emails as Array<{ ok: true; email: string }>;
  return {
    errors,
    valid: {
      player1: { name: names[0], phone: phone1.e164, email: email1.email },
      player2: { name: names[1], phone: phone2.e164, email: email2.email },
    },
  };
}

/** The first error in form order, worded for a single message (store / toast). */
export function firstTeamFieldError(errors: TeamFieldErrors): string | null {
  for (const key of TEAM_FIELD_ORDER) {
    const message = errors[key];
    if (!message) continue;
    if (key.endsWith('Name')) return message;
    return `${key.startsWith('p1') ? 'Player 1' : 'Player 2'}: ${message}`;
  }
  return null;
}
