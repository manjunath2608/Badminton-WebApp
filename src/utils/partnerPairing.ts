import type { Pair, PaymentStatus, RegistrationRequest, Tournament } from '../types';
import type { AddPairInput } from '../stores/pairStore';
import type { PartnerInterestRequest, SoloRegistrationRequest } from '../types/registrationRequest';
import { hasDuplicatePlayerInPairs, normalizePlayerName } from './pairs';
import {
  DUPLICATE_CONTACT_MESSAGE,
  isUnpairedSolo,
  pairContacts,
  personRequestContacts,
  sharedContact,
  soloCategoryId,
} from './registrationContacts';
import { claimRequest, releaseRequest } from './registrationAutoAccept';
import { requestPaymentConfirmed, requestPaymentStatus } from './payment';

/**
 * Pairing two people who registered alone into a team ("looking for a partner").
 *
 * Idempotent and retry-safe, like acceptTeamRequest: the pair id is derived from the two
 * request ids (order independent), so two organizer clients pairing the same two people write
 * the same record, and a retry after a failed "mark resolved" only finishes the resolving.
 */

export type PairablePerson = SoloRegistrationRequest | PartnerInterestRequest;

export interface PairUpPerson {
  requestId: string;
  name: string;
  phone?: string;
  email?: string;
  paymentStatus?: PaymentStatus;
  /** An organizer confirmed this person's payment. */
  paymentConfirmed?: boolean;
  /** Category the person is in right now. */
  categoryId: string;
  createdAt: string;
}

export function soloPairId(requestIdA: string, requestIdB: string): string {
  return `solo-${[requestIdA, requestIdB].sort().join('_')}`;
}

export function personFromRequest(request: PairablePerson): PairUpPerson {
  if (request.type === 'solo_registration') {
    return {
      requestId: request.id,
      name: request.player1.name,
      phone: request.player1.phone || request.requester.phone,
      email: request.player1.email || request.requester.email,
      paymentStatus: requestPaymentStatus(request),
      paymentConfirmed: requestPaymentConfirmed(request),
      categoryId: soloCategoryId(request),
      createdAt: request.createdAt,
    };
  }
  return {
    requestId: request.id,
    name: request.requester.name,
    phone: request.requester.phone,
    email: request.requester.email,
    paymentStatus: requestPaymentStatus(request),
    paymentConfirmed: requestPaymentConfirmed(request),
    categoryId: request.tournamentId,
    createdAt: request.createdAt,
  };
}

/** Team payment: paid only when BOTH people reported paid; an organizer still confirms it. */
export function combinedPaymentStatus(a: PaymentStatus | undefined, b: PaymentStatus | undefined): PaymentStatus {
  return a === 'paid' && b === 'paid' ? 'paid' : 'unpaid';
}

export function buildPairInput(a: PairUpPerson, b: PairUpPerson, pairId: string): AddPairInput {
  return {
    id: pairId,
    // Deterministic across devices (the later of the two registrations).
    createdAt: a.createdAt.localeCompare(b.createdAt) >= 0 ? a.createdAt : b.createdAt,
    tournamentId: a.categoryId,
    teamName: `${a.name} / ${b.name}`,
    player1: { name: a.name, phone: a.phone, email: a.email },
    player2: { name: b.name, phone: b.phone, email: b.email },
    paymentStatus: combinedPaymentStatus(a.paymentStatus, b.paymentStatus),
    // The team is confirmed only when BOTH people were confirmed by an organizer.
    ...(combinedPaymentStatus(a.paymentStatus, b.paymentStatus) === 'paid' && a.paymentConfirmed && b.paymentConfirmed
      ? { paymentConfirmed: true }
      : {}),
    pairedFromSolo: true,
  };
}

export interface PairUpContext {
  tournaments: Record<string, Tournament>;
  pairs: Record<string, Pair>;
}

function waitingLabel(request: PairablePerson): string {
  return request.type === 'solo_registration' ? request.player1.name : request.requester.name;
}

/** Is this request still available to be paired (not withdrawn, rejected or already paired)? */
export function pairableProblem(request: PairablePerson | undefined): string | null {
  if (!request) return 'This request no longer exists';
  const who = waitingLabel(request);
  if (request.pairedPairId) return `${who} is already in a team`;
  if (request.status === 'rejected') return `${who} has been removed (withdrawn or rejected)`;
  if (request.type === 'partner_interest' && request.status !== 'pending') return `${who}'s request was already handled`;
  return null;
}

/**
 * Can these two people become a team? Same category, two different people, neither already in
 * a team there. Does not look at whether the registration window is open: organizers may
 * pair after it closes.
 */
export function evaluatePairUp(
  first: PairablePerson | undefined,
  second: PairablePerson | undefined,
  ctx: PairUpContext
): { ok: true } | { ok: false; error: string } {
  const firstProblem = pairableProblem(first);
  if (firstProblem) return { ok: false, error: firstProblem };
  const secondProblem = pairableProblem(second);
  if (secondProblem) return { ok: false, error: secondProblem };
  if (!first || !second || first.id === second.id) return { ok: false, error: 'Choose two different players' };

  const a = personFromRequest(first);
  const b = personFromRequest(second);
  if (a.categoryId !== b.categoryId) {
    return { ok: false, error: 'These two players are in different categories. Move one of them first.' };
  }
  if (!ctx.tournaments[a.categoryId]) return { ok: false, error: 'This category no longer exists' };

  if (normalizePlayerName(a.name) === normalizePlayerName(b.name)) {
    return { ok: false, error: 'These two requests look like the same person' };
  }
  const contactsA = personRequestContacts(first);
  const contactsB = personRequestContacts(second);
  const shared = sharedContact(contactsA, contactsB);
  if (shared) return { ok: false, error: `These two requests share a ${shared === 'phone' ? 'WhatsApp number' : 'email address'}. They look like the same person.` };

  const categoryPairs = Object.values(ctx.pairs)
    .filter((pair) => pair.tournamentId === a.categoryId && pair.isActive !== false);
  for (const person of [a, b]) {
    if (hasDuplicatePlayerInPairs(categoryPairs, person.name)) {
      return { ok: false, error: `${person.name} is already in a team in this category` };
    }
  }
  for (const pair of categoryPairs) {
    const existing = pairContacts(pair);
    const clash = sharedContact(contactsA, existing) || sharedContact(contactsB, existing);
    if (clash) return { ok: false, error: `${DUPLICATE_CONTACT_MESSAGE[clash]} Matches team "${pair.teamName}".` };
  }
  const teamName = `${a.name} / ${b.name}`.toLowerCase();
  if (categoryPairs.some((pair) => pair.teamName.toLowerCase() === teamName)) {
    return { ok: false, error: `"${a.name} / ${b.name}" is already registered in this category` };
  }
  return { ok: true };
}

export interface PairUpDeps {
  getPairs: () => Record<string, Pair>;
  getRequests: () => Record<string, RegistrationRequest>;
  getTournaments: () => Record<string, Tournament>;
  addPair: (input: AddPairInput) => string;
  /** Mark a request approved with `pairedPairId`. */
  markPaired: (tournamentId: string, requestId: string, pairId: string, resolvedBy: string) => Promise<{ ok: true } | { ok: false; error: string }>;
  /** Reject a request (used to close other interest requests aimed at the paired solo players). */
  rejectRequest: (tournamentId: string, requestId: string, resolvedBy: string, reason?: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

export type PairUpResult =
  | { ok: true; created: boolean; pairId: string; teamName: string }
  | { ok: false; error: string; teamAdded: boolean };

function isPairable(request: RegistrationRequest | undefined): request is PairablePerson {
  return !!request && (request.type === 'solo_registration' || request.type === 'partner_interest');
}

/**
 * Pair two requests (two solo players, or a solo player and a partner-interest request) into
 * one team and resolve both. Re-reads both requests at call time so a withdrawn or already
 * paired player is detected even if the screen is stale.
 */
export async function pairUpRequests(
  firstId: string,
  secondId: string,
  resolvedBy: string,
  deps: PairUpDeps
): Promise<PairUpResult> {
  if (firstId === secondId) return { ok: false, error: 'Choose two different players', teamAdded: false };
  const pairId = soloPairId(firstId, secondId);
  // Both ids are claimed (in this tab) so a double click cannot run the same pairing twice.
  if (!claimRequest(firstId)) return { ok: false, error: 'Already pairing these players', teamAdded: false };
  if (!claimRequest(secondId)) {
    releaseRequest(firstId);
    return { ok: false, error: 'Already pairing these players', teamAdded: false };
  }
  try {
    const requests = deps.getRequests();
    const first = requests[firstId];
    const second = requests[secondId];
    if (!isPairable(first) || !isPairable(second)) {
      return { ok: false, error: 'One of these requests no longer exists', teamAdded: false };
    }

    const existingPair = deps.getPairs()[pairId];
    let created = false;
    if (!existingPair) {
      // A retry may find both requests already resolved by an earlier attempt: that is handled
      // by the existing pair above; otherwise both must still be available.
      const decision = evaluatePairUp(first, second, { tournaments: deps.getTournaments(), pairs: deps.getPairs() });
      if (!decision.ok) return { ok: false, error: decision.error, teamAdded: false };
      deps.addPair(buildPairInput(personFromRequest(first), personFromRequest(second), pairId));
      created = true;
    }

    const pair = deps.getPairs()[pairId];
    const teamName = pair?.teamName || `${personFromRequest(first).name} / ${personFromRequest(second).name}`;
    for (const request of [first, second]) {
      if (request.pairedPairId === pairId && request.status === 'approved') continue;
      const result = await deps.markPaired(request.tournamentId, request.id, pairId, resolvedBy);
      if (!result.ok) {
        return { ok: false, error: `${result.error} The team was added; press Pair up again to finish.`, teamAdded: true };
      }
    }

    // Other visitors who asked for either player can no longer be paired: close them (best effort).
    const soloIds = new Set([first, second].filter((r) => r.type === 'solo_registration').map((r) => r.id));
    for (const other of Object.values(deps.getRequests())) {
      if (other.type !== 'partner_interest' || other.status !== 'pending') continue;
      if (other.id === first.id || other.id === second.id || !soloIds.has(other.targetSoloId)) continue;
      await deps.rejectRequest(other.tournamentId, other.id, resolvedBy, 'The player found a partner');
    }
    return { ok: true, created, pairId, teamName };
  } finally {
    releaseRequest(firstId);
    releaseRequest(secondId);
  }
}

/** Can this waiting solo player be moved to another category? Returns a message, or null when it fits. */
export function checkSoloPlacement(
  solo: SoloRegistrationRequest,
  targetCategoryId: string,
  ctx: PairUpContext & { requests: Record<string, RegistrationRequest> }
): string | null {
  if (!ctx.tournaments[targetCategoryId]) return 'This category no longer exists';
  const contacts = personRequestContacts(solo);
  const name = solo.player1.name;
  const categoryPairs = Object.values(ctx.pairs)
    .filter((pair) => pair.tournamentId === targetCategoryId && pair.isActive !== false);
  if (hasDuplicatePlayerInPairs(categoryPairs, name)) return `${name} is already in a team in that category`;
  for (const pair of categoryPairs) {
    const shared = sharedContact(contacts, pairContacts(pair));
    if (shared) return `${DUPLICATE_CONTACT_MESSAGE[shared]} Matches team "${pair.teamName}".`;
  }
  for (const other of Object.values(ctx.requests)) {
    if (other.id === solo.id || other.type !== 'solo_registration') continue;
    if (other.status === 'rejected' || soloCategoryId(other) !== targetCategoryId) continue;
    const shared = sharedContact(contacts, personRequestContacts(other));
    if (shared) return `${DUPLICATE_CONTACT_MESSAGE[shared]} ${other.player1.name} is already listed there.`;
  }
  return null;
}

/** Unpaired solo players (pending or waiting) of the given categories, oldest first. */
export function unpairedSolosIn(
  requests: Record<string, RegistrationRequest>,
  categoryIds: ReadonlySet<string>
): SoloRegistrationRequest[] {
  return Object.values(requests)
    .filter(isUnpairedSolo)
    .filter((request) => categoryIds.has(soloCategoryId(request)))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

/** Count per category id, for the badges in the organizer UI. */
export function unpairedCountsByCategory(requests: Record<string, RegistrationRequest>): Map<string, number> {
  const counts = new Map<string, number>();
  Object.values(requests).filter(isUnpairedSolo).forEach((request) => {
    const id = soloCategoryId(request);
    counts.set(id, (counts.get(id) || 0) + 1);
  });
  return counts;
}

