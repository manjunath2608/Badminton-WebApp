import type { Pair, RegistrationRequest, Tournament, TeamRegistrationRequest } from '../types';
import type { SoloRegistrationRequest } from '../types/registrationRequest';
import type { AddPairInput } from '../stores/pairStore';
import {
  getRegistrationWindowState,
  isRegistrationStatus,
  parseInstant,
  resolveRegistrationWindow,
} from './registrationWindow';
import { hasDuplicatePlayerInPairs, normalizePlayerName } from './pairs';
import {
  DUPLICATE_CONTACT_MESSAGE,
  isUnpairedSolo,
  pairContacts,
  personRequestContacts,
  requestIsSolo,
  requestIsTeamRegistration,
  sharedContact,
  soloCategoryId,
  teamRequestContacts,
} from './registrationContacts';
import { PAYMENT_LABELS, requestPaymentConfirmed, requestPaymentState, requestPaymentStatus } from './payment';

/**
 * Auto-accept of public team registrations by organizer clients.
 *
 * Duplicate safety across tabs/devices: the pair created for a request uses the
 * REQUEST ID as its pair id (and createdAt = request.createdAt), so two clients that
 * both process the same request write the same record rather than two teams. Within a
 * tab, a synchronous in-flight set stops the same request being processed twice.
 * (A Firebase transaction on the request status is not used: the rules only allow
 * pending/approved/rejected, so there is no intermediate "claimed" state, and the
 * deterministic id already makes the race harmless.)
 */

export type AutoAcceptSkipCode =
  | 'disabled'
  | 'unknown_category'
  | 'category_closed'
  | 'outside_window'
  | 'duplicate_team'
  | 'duplicate_player'
  | 'duplicate_contact';

export type AutoAcceptDecision =
  | { action: 'accept' }
  | { action: 'already_added' }
  | { action: 'skip'; code: AutoAcceptSkipCode; reason: string };

export interface AutoAcceptContext {
  tournaments: Record<string, Tournament>;
  pairs: Record<string, Pair>;
  requests: Record<string, RegistrationRequest>;
}

/** Category-level value wins, then the parent's; undefined means ON. */
export function isAutoAcceptEnabled(category: Tournament | undefined, tournaments: Record<string, Tournament>): boolean {
  if (!category) return false;
  if (typeof category.autoAcceptRegistrations === 'boolean') return category.autoAcceptRegistrations;
  const parent = category.parentTournamentId ? tournaments[category.parentTournamentId] : undefined;
  return parent?.autoAcceptRegistrations !== false;
}

function skip(code: AutoAcceptSkipCode, reason: string): AutoAcceptDecision {
  return { action: 'skip', code, reason };
}

function requestOrder(a: RegistrationRequest, b: RegistrationRequest) {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

export function evaluateAutoAccept(request: RegistrationRequest, ctx: AutoAcceptContext): AutoAcceptDecision {
  if (!requestIsTeamRegistration(request) || request.status !== 'pending') {
    return skip('disabled', 'Only pending team registrations are added automatically');
  }
  const category = ctx.tournaments[request.tournamentId];
  if (!category) return skip('unknown_category', 'This category no longer exists');
  if (!isAutoAcceptEnabled(category, ctx.tournaments)) {
    return skip('disabled', 'Automatic adding is turned off for this event. Approve manually.');
  }

  const categoryPairs = Object.values(ctx.pairs)
    .filter((pair) => pair.tournamentId === request.tournamentId && pair.isActive !== false);

  // Retry-safe: an earlier attempt may have created the team but failed to resolve the request.
  // (the id check is global: an organizer may have moved the team to another category since.)
  if (ctx.pairs[request.id]) return { action: 'already_added' };
  const sameTeam = categoryPairs.find((pair) => pair.teamName.toLowerCase() === request.teamName.toLowerCase());
  if (sameTeam
    && normalizePlayerName(sameTeam.player1.name) === normalizePlayerName(request.player1.name)
    && normalizePlayerName(sameTeam.player2.name) === normalizePlayerName(request.player2.name)) {
    return { action: 'already_added' };
  }

  if (!isRegistrationStatus(category.status)) {
    return skip('category_closed', 'This category is no longer open for registration. Approve manually if the team should still join.');
  }
  const submittedAt = parseInstant(request.createdAt);
  if (submittedAt === null) return skip('outside_window', 'The submission time is unreadable. Check it manually.');
  const windowState = getRegistrationWindowState(
    { status: category.status, ...resolveRegistrationWindow(category, ctx.tournaments) },
    submittedAt
  );
  if (windowState.phase !== 'open') {
    return skip('outside_window', 'Submitted outside the registration window. Approve manually if the team should still join.');
  }

  if (sameTeam) return skip('duplicate_team', `A team called "${request.teamName}" is already registered with different players.`);
  if (hasDuplicatePlayerInPairs(categoryPairs, request.player1.name) || hasDuplicatePlayerInPairs(categoryPairs, request.player2.name)) {
    return skip('duplicate_player', 'One of these players is already registered in this category.');
  }

  const contacts = teamRequestContacts(request);
  for (const pair of categoryPairs) {
    const shared = sharedContact(contacts, pairContacts(pair));
    if (shared) return skip('duplicate_contact', `${DUPLICATE_CONTACT_MESSAGE[shared]} Matches team "${pair.teamName}".`);
  }
  // Earlier still-pending requests with the same contact win; this one waits for the organizer.
  for (const other of Object.values(ctx.requests)) {
    if (other.id === request.id || !requestIsTeamRegistration(other)) continue;
    if (other.tournamentId !== request.tournamentId || other.status !== 'pending') continue;
    if (requestOrder(other, request) >= 0) continue;
    const shared = sharedContact(contacts, teamRequestContacts(other));
    if (shared) return skip('duplicate_contact', `${DUPLICATE_CONTACT_MESSAGE[shared]} An earlier request "${other.teamName}" is pending.`);
  }

  // The same person is already waiting for a partner here: a team entry would double-book them.
  for (const other of Object.values(ctx.requests)) {
    if (!isUnpairedSolo(other) || soloCategoryId(other) !== request.tournamentId) continue;
    const shared = sharedContact(contacts, personRequestContacts(other));
    if (shared) {
      return skip('duplicate_contact', `${DUPLICATE_CONTACT_MESSAGE[shared]} ${other.player1.name} is waiting for a partner in this category.`);
    }
  }

  return { action: 'accept' };
}

/**
 * Solo registrations are never turned into a team automatically. "Accepting" one only puts the
 * player on the waiting list (status approved) so they can be paired later.
 */
export function evaluateSoloAutoAccept(request: SoloRegistrationRequest, ctx: AutoAcceptContext): AutoAcceptDecision {
  if (request.status !== 'pending' || request.pairedPairId) {
    return skip('disabled', 'Only pending solo registrations are listed automatically');
  }
  const categoryId = soloCategoryId(request);
  const category = ctx.tournaments[categoryId];
  if (!category) return skip('unknown_category', 'This category no longer exists');
  if (!isAutoAcceptEnabled(category, ctx.tournaments)) {
    return skip('disabled', 'Automatic adding is turned off for this event. Accept manually.');
  }
  if (!isRegistrationStatus(category.status)) {
    return skip('category_closed', 'This category is no longer open for registration. Accept manually if the player should still be listed.');
  }
  const submittedAt = parseInstant(request.createdAt);
  if (submittedAt === null) return skip('outside_window', 'The submission time is unreadable. Check it manually.');
  const windowState = getRegistrationWindowState(
    { status: category.status, ...resolveRegistrationWindow(category, ctx.tournaments) },
    submittedAt
  );
  if (windowState.phase !== 'open') {
    return skip('outside_window', 'Submitted outside the registration window. Accept manually if the player should still be listed.');
  }
  const contacts = personRequestContacts(request);
  for (const pair of Object.values(ctx.pairs)) {
    if (pair.tournamentId !== categoryId || pair.isActive === false) continue;
    const shared = sharedContact(contacts, pairContacts(pair));
    if (shared) return skip('duplicate_contact', `${DUPLICATE_CONTACT_MESSAGE[shared]} Matches team "${pair.teamName}".`);
  }
  for (const other of Object.values(ctx.requests)) {
    if (other.id === request.id || other.status === 'rejected') continue;
    if (requestIsTeamRegistration(other) && other.tournamentId === categoryId) {
      const shared = sharedContact(contacts, teamRequestContacts(other));
      if (shared) return skip('duplicate_contact', `${DUPLICATE_CONTACT_MESSAGE[shared]} Matches team request "${other.teamName}".`);
    }
    if (requestIsSolo(other) && soloCategoryId(other) === categoryId && requestOrder(other, request) < 0) {
      const shared = sharedContact(contacts, personRequestContacts(other));
      if (shared) return skip('duplicate_contact', `${DUPLICATE_CONTACT_MESSAGE[shared]} An earlier solo request from ${other.player1.name} exists.`);
    }
  }
  return { action: 'accept' };
}

// ── Shared approval (manual Approve button and auto-accept) ───────────────

type ApproveResult = { ok: true } | { ok: false; error: string };

export interface AcceptDeps {
  getPairs: () => Record<string, Pair>;
  addPair: (input: AddPairInput) => string;
  approveRequest: (tournamentId: string, requestId: string, resolvedBy: string) => Promise<ApproveResult>;
}

export type AcceptResult =
  | { ok: true; created: boolean }
  | { ok: false; error: string; teamAdded: boolean; created: boolean };

/**
 * Can this request's team be added to the given category? Checks team name, players and
 * contacts against the active teams there. Returns a friendly message, or null when it fits.
 */
export function checkTeamPlacement(
  request: TeamRegistrationRequest,
  targetId: string,
  pairs: Record<string, Pair>
): string | null {
  const targetPairs = Object.values(pairs)
    .filter((pair) => pair.tournamentId === targetId && pair.isActive !== false && pair.id !== request.id);
  if (targetPairs.some((pair) => pair.teamName.toLowerCase() === request.teamName.toLowerCase())) {
    return `"${request.teamName}" is already registered in this category`;
  }
  if (hasDuplicatePlayerInPairs(targetPairs, request.player1.name) || hasDuplicatePlayerInPairs(targetPairs, request.player2.name)) {
    return 'One of these players is already registered in this category';
  }
  const contacts = teamRequestContacts(request);
  for (const pair of targetPairs) {
    const shared = sharedContact(contacts, pairContacts(pair));
    if (shared) return `${DUPLICATE_CONTACT_MESSAGE[shared]} Matches team "${pair.teamName}".`;
  }
  return null;
}

/**
 * Turn a team request into a pair, then mark the request approved. The pair goes into
 * `targetTournamentId` (an organizer may approve into a different category than the one the
 * registrant picked); the request itself stays under its original category path, and the
 * original choice is kept on the pair as `requestedCategoryId`.
 * Idempotent: a retry after a failed resolve only finishes resolving.
 */
export async function acceptTeamRequest(
  request: TeamRegistrationRequest,
  resolvedBy: string,
  deps: AcceptDeps,
  targetTournamentId: string = request.tournamentId
): Promise<AcceptResult> {
  const pairs = deps.getPairs();
  // The pair id is the request id, so an existing pair means an earlier attempt (possibly since
  // moved to another category) already created the team.
  // An identical team (same name and players) entered by hand counts as already added.
  const sameTeam = Object.values(pairs).find((pair) => (
    pair.tournamentId === targetTournamentId
    && pair.isActive !== false
    && pair.teamName.toLowerCase() === request.teamName.toLowerCase()
    && normalizePlayerName(pair.player1.name) === normalizePlayerName(request.player1.name)
    && normalizePlayerName(pair.player2.name) === normalizePlayerName(request.player2.name)
  ));
  const alreadyCreated = !!pairs[request.id] || !!sameTeam;

  let created = false;
  if (!alreadyCreated) {
    const conflict = checkTeamPlacement(request, targetTournamentId, pairs);
    if (conflict) return { ok: false, error: conflict, teamAdded: false, created: false };
    const paymentStatus = requestPaymentStatus(request);
    deps.addPair({
      id: request.id,
      createdAt: request.createdAt,
      tournamentId: targetTournamentId,
      ...(targetTournamentId !== request.tournamentId ? { requestedCategoryId: request.tournamentId } : {}),
      teamName: request.teamName,
      // Private pairs keep both partners' contacts for organizers; the public snapshot
      // blanks players entirely. Legacy requests only carry the registrant's contact (player 1).
      player1: {
        name: request.player1.name,
        phone: request.player1.phone || request.requester.phone,
        email: request.player1.email || request.requester.email,
      },
      player2: {
        name: request.player2.name,
        phone: request.player2.phone,
        email: request.player2.email,
      },
      ...(request.skillLevel ? { skillLevel: request.skillLevel } : {}),
      ...(paymentStatus ? { paymentStatus } : {}),
      ...(paymentStatus === 'paid' && requestPaymentConfirmed(request) ? { paymentConfirmed: true } : {}),
    });
    created = true;
  }

  // The request lives under its original category path regardless of where the team went.
  const result = await deps.approveRequest(request.tournamentId, request.id, resolvedBy);
  if (!result.ok) return { ok: false, error: result.error, teamAdded: created || alreadyCreated, created };
  return { ok: true, created };
}

// ── In-flight guard shared by the manual button and the auto-accept loop ──

const inFlight = new Set<string>();

/** Synchronous claim: returns false when this request is already being processed in this tab. */
export function claimRequest(requestId: string): boolean {
  if (inFlight.has(requestId)) return false;
  inFlight.add(requestId);
  return true;
}

export function releaseRequest(requestId: string): void {
  inFlight.delete(requestId);
}

// ── Auto-accept loop ──────────────────────────────────────────────────────

export interface AutoAcceptNotice {
  type: 'success' | 'warning';
  message: string;
  /** Request the notice is about, and the category it belongs to (for persistent notifications). */
  requestId?: string;
  categoryId?: string;
}

export interface AutoAcceptRunDeps extends AcceptDeps {
  getTournaments: () => Record<string, Tournament>;
  getRequests: () => Record<string, RegistrationRequest>;
  notify: (notice: AutoAcceptNotice) => void;
}

export function categoryLabelOf(tournament: Tournament | undefined): string {
  return tournament?.categoryLabel || tournament?.name || 'Category';
}

/**
 * Process pending team requests for the given category tournament ids, oldest first.
 * `notified` remembers requests already reported as needing manual review.
 */
export async function runAutoAccept(
  tournamentIds: ReadonlySet<string>,
  resolvedBy: string,
  deps: AutoAcceptRunDeps,
  notified: Set<string>
): Promise<{ accepted: string[]; skipped: string[] }> {
  const accepted: string[] = [];
  const skipped: string[] = [];
  const pending = Object.values(deps.getRequests())
    .filter((request): request is TeamRegistrationRequest => (
      requestIsTeamRegistration(request) && request.status === 'pending' && tournamentIds.has(request.tournamentId)
    ))
    .sort(requestOrder);

  for (const request of pending) {
    if (!claimRequest(request.id)) continue;
    try {
      // Re-read fresh state each iteration: earlier iterations add pairs / resolve requests.
      const current = deps.getRequests()[request.id];
      if (!current || current.status !== 'pending' || !requestIsTeamRegistration(current)) continue;
      const tournaments = deps.getTournaments();
      const decision = evaluateAutoAccept(current, {
        tournaments,
        pairs: deps.getPairs(),
        requests: deps.getRequests(),
      });
      if (decision.action === 'skip') {
        if (decision.code !== 'disabled' && !notified.has(current.id)) {
          notified.add(current.id);
          deps.notify({
            type: 'warning',
            message: `Registration "${current.teamName}" needs manual review: ${decision.reason}`,
            requestId: current.id,
            categoryId: current.tournamentId,
          });
        }
        skipped.push(current.id);
        continue;
      }

      const result = await acceptTeamRequest(current, resolvedBy, deps);
      if (!result.ok && !result.teamAdded) skipped.push(current.id);
      if (result.ok) accepted.push(current.id);
      // Tell the organizer about every team this client actually added, even when the
      // follow-up "mark approved" write failed (the retry will not announce it again).
      if (result.created) {
        const payment = PAYMENT_LABELS[requestPaymentState(requestPaymentStatus(current))];
        deps.notify({
          type: 'success',
          message: `New team registered: ${current.teamName} (${categoryLabelOf(tournaments[current.tournamentId])}) — ${payment}`,
        });
      }
    } finally {
      releaseRequest(request.id);
    }
  }

  // Solo registrations: only listed as "looking for a partner", never paired automatically.
  const pendingSolos = Object.values(deps.getRequests())
    .filter((request): request is SoloRegistrationRequest => (
      requestIsSolo(request) && request.status === 'pending' && tournamentIds.has(request.tournamentId)
    ))
    .sort(requestOrder);
  for (const request of pendingSolos) {
    if (!claimRequest(request.id)) continue;
    try {
      const current = deps.getRequests()[request.id];
      if (!current || current.status !== 'pending' || !requestIsSolo(current)) continue;
      const decision = evaluateSoloAutoAccept(current, {
        tournaments: deps.getTournaments(),
        pairs: deps.getPairs(),
        requests: deps.getRequests(),
      });
      if (decision.action === 'skip') {
        if (decision.code !== 'disabled' && !notified.has(current.id)) {
          notified.add(current.id);
          deps.notify({
            type: 'warning',
            message: `Solo registration "${current.player1.name}" needs manual review: ${decision.reason}`,
            requestId: current.id,
            categoryId: soloCategoryId(current),
          });
        }
        skipped.push(current.id);
        continue;
      }
      const result = await deps.approveRequest(current.tournamentId, current.id, resolvedBy);
      if (result.ok) {
        accepted.push(current.id);
        deps.notify({
          type: 'success',
          message: `New player looking for a partner: ${current.player1.name} (${categoryLabelOf(deps.getTournaments()[soloCategoryId(current)])})`,
        });
      } else {
        skipped.push(current.id);
      }
    } finally {
      releaseRequest(request.id);
    }
  }
  return { accepted, skipped };
}
