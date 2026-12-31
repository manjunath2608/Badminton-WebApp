import { validateEmail } from './email';
import { normalizePlayerName } from './pairs';
import { normalizeSwedishMobile } from './swedishPhone';
import { canonicalPlayerName } from './playerName';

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
  return canonicalPlayerName(name ?? '');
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

// ── Solo registration / partner interest (one person) ─────────────────────

export type SoloFieldKey = 'name' | 'phone' | 'email';
export type SoloFieldErrors = Partial<Record<SoloFieldKey, string>>;

export interface SoloFieldsResult {
  errors: SoloFieldErrors;
  /** Present only when there are no errors. */
  valid?: ValidTeamPlayer;
}

/** One person: name, Swedish mobile (E.164) and email. Shared by the form and the store. */
export function validateSoloFields(input: TeamPlayerFields | undefined | null): SoloFieldsResult {
  const errors: SoloFieldErrors = {};
  const name = cleanPlayerName(input?.name);
  if (!name) errors.name = 'Name is required';
  const phone = normalizeSwedishMobile(input?.whatsapp);
  if (!phone.ok) errors.phone = phone.error;
  const email = validateEmail(input?.email);
  if (!email.ok) errors.email = email.error;
  if (Object.keys(errors).length > 0 || !phone.ok || !email.ok) return { errors };
  return { errors, valid: { name, phone: phone.e164, email: email.email } };
}

export const PUBLIC_NOTE_MAX_LENGTH = 80;
export const FIRST_NAME_MAX_LENGTH = 30;

const NOTE_EMAIL_PATTERN = /\S+@\S+/;
const NOTE_PHONE_PATTERN = /(?:\d[\s().-]*){7,}/;
const NOTE_LINK_PATTERN = /https?:|www\.|wa\.me/i;

/** True when a public note would leak a way to contact the person (email, number, link). */
export function noteLooksLikeContact(note: string): boolean {
  return NOTE_EMAIL_PATTERN.test(note) || NOTE_PHONE_PATTERN.test(note) || NOTE_LINK_PATTERN.test(note);
}

export type PublicNoteResult = { ok: true; note: string | undefined } | { ok: false; error: string };

/** Optional public note: trimmed, max 80 characters, no contact details. */
export function validatePublicNote(value: string | undefined | null): PublicNoteResult {
  const note = (value ?? '').trim().replace(/\s+/g, ' ');
  if (!note) return { ok: true, note: undefined };
  if (note.length > PUBLIC_NOTE_MAX_LENGTH) {
    return { ok: false, error: `Keep the note under ${PUBLIC_NOTE_MAX_LENGTH} characters` };
  }
  if (noteLooksLikeContact(note)) {
    return { ok: false, error: 'Do not put phone numbers, emails or links in the public note' };
  }
  return { ok: true, note };
}

/** First given name only, as shown on the public list. */
export function publicFirstName(name: string | undefined | null): string {
  const first = cleanPlayerName(name).split(' ')[0] ?? '';
  return first.slice(0, FIRST_NAME_MAX_LENGTH);
}
