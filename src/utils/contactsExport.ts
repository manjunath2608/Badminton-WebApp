import type { Pair } from '../types';
import { normalizeEmail } from './email';
import type { SoloRegistrationRequest } from '../types/registrationRequest';
import { PAYMENT_LABELS, pairPaymentState, requestPaymentStateOf } from './payment';
import { phoneKey, soloCategoryId } from './registrationContacts';
import { formatSwedishMobile } from './swedishPhone';

/**
 * Organizer-only contact helpers (copy lists, CSV export). Nothing here is ever sent to the
 * public snapshot: public pairs blank both players and carry no contact fields.
 */

export interface ContactRow {
  category: string;
  team: string;
  player1: { name: string; phone: string; email: string };
  player2: { name: string; phone: string; email: string };
  payment: string;
}

/** Withdrawn teams are not contacted by default. */
export function contactablePairs(pairs: Pair[]): Pair[] {
  return pairs.filter((pair) => pair.isActive !== false && !pair.withdrawnAt);
}

export function collectEmails(pairs: Pair[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  contactablePairs(pairs).forEach((pair) => {
    [pair.player1.email, pair.player2.email].forEach((raw) => {
      const email = normalizeEmail(raw);
      if (email && !seen.has(email)) {
        seen.add(email);
        out.push(email);
      }
    });
  });
  return out;
}

/** Normalised E.164 numbers (deduplicated). */
export function collectPhones(pairs: Pair[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  contactablePairs(pairs).forEach((pair) => {
    [pair.player1.phone, pair.player2.phone].forEach((raw) => {
      const phone = phoneKey(raw);
      if (phone && !seen.has(phone)) {
        seen.add(phone);
        out.push(phone);
      }
    });
  });
  return out;
}

/** Comma-separated, ready to paste into a BCC field. */
export function emailsForBcc(pairs: Pair[]): string {
  return collectEmails(pairs).join(', ');
}

/** One number per line, e.g. for building a WhatsApp broadcast list. */
export function phonesForClipboard(pairs: Pair[]): string {
  return collectPhones(pairs).join('\n');
}

export function buildContactRows(pairs: Pair[], categoryLabelOf: (tournamentId: string) => string): ContactRow[] {
  return contactablePairs(pairs).map((pair) => ({
    category: categoryLabelOf(pair.tournamentId),
    team: pair.teamName,
    player1: { name: pair.player1.name, phone: pair.player1.phone ?? '', email: pair.player1.email ?? '' },
    player2: { name: pair.player2.name, phone: pair.player2.phone ?? '', email: pair.player2.email ?? '' },
    payment: PAYMENT_LABELS[pairPaymentState(pair)],
  }));
}

/** Team column of a person who is still looking for a partner. */
export const NO_PARTNER_TEAM_LABEL = '(looking for a partner)';

/** One row per player waiting for a partner, so the export also tells who has paid for them. */
export function buildSoloContactRows(solos: SoloRegistrationRequest[], categoryLabelOf: (tournamentId: string) => string): ContactRow[] {
  return solos.map((solo) => ({
    category: categoryLabelOf(soloCategoryId(solo)),
    team: NO_PARTNER_TEAM_LABEL,
    player1: {
      name: solo.player1.name,
      phone: solo.player1.phone || solo.requester.phone || '',
      email: solo.player1.email || solo.requester.email || '',
    },
    player2: { name: '', phone: '', email: '' },
    payment: PAYMENT_LABELS[requestPaymentStateOf(solo)],
  }));
}

export const CSV_HEADERS = [
  'Category',
  'Team',
  'Player 1 name',
  'Player 1 WhatsApp',
  'Player 1 email',
  'Player 2 name',
  'Player 2 WhatsApp',
  'Player 2 email',
] as const;

/** Only admins / owners get this column (see canManagePayments); everyone else's CSV has no payment data. */
export const PAYMENT_CSV_HEADER = 'Payment status';

const PHONE_CELL = /^\+\d[\d ]*$/;

/**
 * One CSV cell for Swedish Excel (';' delimiter). Fields starting with = + - @ TAB or CR get a
 * leading apostrophe so a spreadsheet can never run them as formulas; the only exception is a
 * pure phone number ("+46 70 123 45 67"), which cannot execute and would otherwise show an
 * apostrophe. Fields containing ; " CR or LF are quoted with doubled quotes.
 */
export function csvCell(value: string): string {
  let text = value ?? '';
  if (/^[=+\-@\t\r]/.test(text) && !PHONE_CELL.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function phoneForCsv(phone: string): string {
  const key = phoneKey(phone);
  return key ? formatSwedishMobile(key) : phone;
}

/** UTF-8 BOM + CRLF rows, so Excel opens å/ä/ö correctly with the Swedish list separator. */
export function buildContactsCsv(rows: ContactRow[], { includePayment = false }: { includePayment?: boolean } = {}): string {
  const lines = [(includePayment ? [...CSV_HEADERS, PAYMENT_CSV_HEADER] : [...CSV_HEADERS]).map(csvCell).join(';')];
  rows.forEach((row) => {
    lines.push([
      row.category,
      row.team,
      row.player1.name,
      phoneForCsv(row.player1.phone),
      row.player1.email,
      row.player2.name,
      phoneForCsv(row.player2.phone),
      row.player2.email,
      ...(includePayment ? [row.payment] : []),
    ].map(csvCell).join(';'));
  });
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function contactsCsvFilename(eventName: string, date = new Date()): string {
  const slug = eventName
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'tournament';
  return `contacts-${slug}-${date.toISOString().slice(0, 10)}.csv`;
}

/** Browser download of a text file. Not unit-tested (jsdom has no real Blob download). */
export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
