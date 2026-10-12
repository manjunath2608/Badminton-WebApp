import type { Pair } from '../types/pair';
import type { RegistrationRequest, SoloRegistrationRequest, TeamRegistrationRequest } from '../types/registrationRequest';
import type { Tournament } from '../types';
import { feePerPerson, resolveCategoryFee } from './eventBriefing';
import { contactablePairs } from './contactsExport';
import { pairPaymentState, requestPaymentStateOf, type PaymentState } from './payment';
import { isUnpairedSolo, pairContacts, personRequestContacts, soloCategoryId, teamRequestContacts } from './registrationContacts';
import { normalizeEmail } from './email';

/**
 * Organizer-only payment bookkeeping. Money is owed per team (a registered team, or a pending
 * team request) and per person (a player waiting for a partner). Team-up requests have an
 * unpaid / reported badge and a control, but are NOT counted here: the person they want to team
 * with is already counted, and several people may ask for the same player.
 */

export interface PayableEntry {
  key: string;
  kind: 'team' | 'team_request' | 'solo';
  name: string;
  /** Category tournament the fee belongs to. */
  tournamentId: string;
  state: PaymentState;
  /** SEK owed: the team fee for a team, half of it for one person. */
  amount: number;
  phones: string[];
  emails: string[];
}

export interface PaymentSummary {
  entries: PayableEntry[];
  paid: number;
  reported: number;
  unpaid: number;
  total: number;
  /** Everything owed, in SEK. */
  expected: number;
  /** Confirmed by an organizer, in SEK. */
  collected: number;
  /** Said to be paid by the registrant but not yet confirmed, in SEK. */
  reportedAmount: number;
  unpaidPhones: string[];
  unpaidEmails: string[];
}

/** Fee per team for a category tournament: the root event's category fee, else its default. */
export function feePerTeamFor(tournaments: Record<string, Tournament>, tournamentId: string): number {
  const tournament = tournaments[tournamentId];
  if (!tournament) return resolveCategoryFee({ registrationInfo: undefined } as Tournament, '').fee;
  const root = tournament.parentTournamentId ? tournaments[tournament.parentTournamentId] ?? tournament : tournament;
  return resolveCategoryFee(root, tournament.categoryId ?? '').fee;
}

export interface BuildPaymentSummaryInput {
  pairs: Pair[];
  requests: Record<string, RegistrationRequest>;
  /** Category tournament ids in scope (a single id for a plain tournament). */
  tournamentIds: ReadonlySet<string>;
  feePerTeamOf: (tournamentId: string) => number;
}

export function buildPaymentSummary({ pairs, requests, tournamentIds, feePerTeamOf }: BuildPaymentSummaryInput): PaymentSummary {
  const entries: PayableEntry[] = [];
  const scoped = new Set(tournamentIds);

  contactablePairs(pairs).filter((pair) => scoped.has(pair.tournamentId)).forEach((pair) => {
    const contacts = pairContacts(pair);
    entries.push({
      key: `pair:${pair.id}`,
      kind: 'team',
      name: pair.teamName,
      tournamentId: pair.tournamentId,
      state: pairPaymentState(pair),
      amount: feePerTeamOf(pair.tournamentId),
      phones: contacts.phones,
      emails: contacts.emails,
    });
  });

  // An accepted team request becomes a team with the same id; until the request itself is marked
  // approved it must not be counted twice.
  const pairIds = new Set(pairs.map((pair) => pair.id));
  Object.values(requests).forEach((request) => {
    if (request.type === 'team_registration' && request.status === 'pending' && scoped.has(request.tournamentId) && !pairIds.has(request.id)) {
      const team: TeamRegistrationRequest = request;
      const contacts = teamRequestContacts(team);
      entries.push({
        key: `request:${request.id}`,
        kind: 'team_request',
        name: team.teamName,
        tournamentId: team.tournamentId,
        state: requestPaymentStateOf(team),
        amount: feePerTeamOf(team.tournamentId),
        phones: contacts.phones,
        emails: contacts.emails,
      });
    } else if (isUnpairedSolo(request) && scoped.has(soloCategoryId(request))) {
      const solo: SoloRegistrationRequest = request;
      const categoryId = soloCategoryId(solo);
      const contacts = personRequestContacts(solo);
      entries.push({
        key: `solo:${solo.id}`,
        kind: 'solo',
        name: solo.player1.name,
        tournamentId: categoryId,
        state: requestPaymentStateOf(solo),
        amount: feePerPerson(feePerTeamOf(categoryId)),
        phones: contacts.phones,
        emails: contacts.emails,
      });
    }
  });

  const sum = (state: PaymentState) => entries.filter((entry) => entry.state === state).reduce((total, entry) => total + entry.amount, 0);
  const unpaidEntries = entries.filter((entry) => entry.state === 'unpaid');
  return {
    entries,
    paid: entries.filter((entry) => entry.state === 'paid').length,
    reported: entries.filter((entry) => entry.state === 'reported_paid').length,
    unpaid: unpaidEntries.length,
    total: entries.length,
    expected: entries.reduce((total, entry) => total + entry.amount, 0),
    collected: sum('paid'),
    reportedAmount: sum('reported_paid'),
    unpaidPhones: Array.from(new Set(unpaidEntries.flatMap((entry) => entry.phones))),
    unpaidEmails: Array.from(new Set(unpaidEntries.flatMap((entry) => entry.emails.map((email) => normalizeEmail(email)).filter(Boolean)))),
  };
}
