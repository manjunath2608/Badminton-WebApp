import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import { getFirebaseDatabase } from '../lib/firebase';
import { onValue, ref, set as firebaseSet, update as firebaseUpdate } from 'firebase/database';
import { useTournamentStore } from './tournamentStore';
import {
  getRegistrationWindowState,
  registrationRejectionMessage,
  resolveRegistrationWindow,
} from '../utils/registrationWindow';
import {
  firstTeamFieldError,
  publicFirstName,
  validatePublicNote,
  validateSoloFields,
  validateTeamFields,
} from '../utils/registrationForm';
import { useSeekingPartnersStore } from './seekingPartnersStore';
import { sanitizePublicSeekingPartner } from '../utils/seekingPartners';
import { getPublicRootTournamentId } from '../utils/shareLinks';
import { paymentNote } from '../utils/payment';
import { usePairStore } from './pairStore';
import type { PaymentStatus } from '../types/pair';
import {
  DUPLICATE_CONTACT_MESSAGE,
  pairContacts,
  personRequestContacts,
  requestIsPartnerInterest,
  requestIsSolo,
  requestIsTeamRegistration,
  sharedContact,
  soloCategoryId,
  teamRequestContacts,
  type ContactKeys,
} from '../utils/registrationContacts';
import type {
  CheckInRegistrationRequest,
  CheckInRegistrationRequestInput,
  PartnerInterestRequest,
  PartnerInterestRequestInput,
  RegistrationRequest,
  RegistrationRequestContact,
  SoloRegistrationRequest,
  SoloRegistrationRequestInput,
  TeamRegistrationRequest,
  TeamRegistrationRequestInput,
} from '../types/registrationRequest';

type RequestResult = { ok: true; id: string } | { ok: false; error: string };
type WriteResult = RequestResult | { ok: false; error: string; permissionDenied: true };
type ResolutionResult = { ok: true } | { ok: false; error: string };

interface RegistrationRequestState {
  requests: Record<string, RegistrationRequest>;
  /** Tournaments whose requests this client has actually loaded (publishing needs a complete view). */
  loadedTournamentIds: Record<string, true>;
  setRequests: (requests: Record<string, RegistrationRequest>) => void;
  /** Replace only one tournament's requests so several subscriptions can coexist. */
  setRequestsForTournament: (tournamentId: string, requests: Record<string, RegistrationRequest>) => void;
  submitTeamRegistrationRequest: (input: TeamRegistrationRequestInput) => Promise<RequestResult>;
  submitCheckInRequest: (input: CheckInRegistrationRequestInput) => Promise<RequestResult>;
  /** "I don't have a partner yet": one person, listed as looking for a partner once accepted. */
  submitSoloRegistrationRequest: (input: SoloRegistrationRequestInput) => Promise<RequestResult>;
  /** A visitor asks the organizer to pair them with a listed solo player. */
  submitPartnerInterestRequest: (input: PartnerInterestRequestInput) => Promise<RequestResult>;
  /** Organizer: mark a solo / interest request as paired into `pairId` (approved + pairedPairId). */
  markRequestPaired: (tournamentId: string, requestId: string, pairId: string, resolvedBy: string) => Promise<ResolutionResult>;
  /** Organizer: move a waiting solo player to another category (the request keeps its path). */
  moveSoloToCategory: (tournamentId: string, requestId: string, categoryId: string) => Promise<ResolutionResult>;
  /**
   * Organizer: record that a team / person has (or has not) paid. 'paid' also sets
   * `paymentConfirmed`; 'unpaid' writes both fields explicitly (never deletes them, so a legacy
   * "Payment reported" note cannot resurrect a stale state). The local store updates first so the
   * UI answers at once, even offline; a rejected write rolls the change back.
   */
  setRequestPayment: (tournamentId: string, requestId: string, status: PaymentStatus) => Promise<ResolutionResult>;
  approveRegistrationRequest: (tournamentId: string, requestId: string, resolvedBy: string) => Promise<ResolutionResult>;
  rejectRegistrationRequest: (
    tournamentId: string,
    requestId: string,
    resolvedBy: string,
    reason?: string
  ) => Promise<ResolutionResult>;
}

function cleanForFirebase(value: unknown): unknown {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(cleanForFirebase).filter((item) => item !== undefined);

  const cleaned: Record<string, unknown> = {};
  Object.entries(value).forEach(([key, entry]) => {
    const cleanedEntry = cleanForFirebase(entry);
    if (cleanedEntry !== undefined) cleaned[key] = cleanedEntry;
  });
  return cleaned;
}

function trimOptional(value?: string) {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function normalizeContact(contact: RegistrationRequestContact): RegistrationRequestContact {
  return {
    name: contact.name.trim(),
    ...(trimOptional(contact.email) ? { email: trimOptional(contact.email) } : {}),
    ...(trimOptional(contact.phone) ? { phone: trimOptional(contact.phone) } : {}),
  };
}

interface ValidPlayer { name: string; phone: string; email: string }

/**
 * Both partners need a name, a Swedish mobile number and an email, and the two must be
 * different people (different name, different number, different email). Phones are
 * normalised to E.164 and emails lower-cased. Shared with the form (validateTeamFields).
 */
export function validateTeamInput(input: Pick<TeamRegistrationRequestInput, 'player1' | 'player2'>):
  { ok: true; player1: ValidPlayer; player2: ValidPlayer } | { ok: false; error: string } {
  const result = validateTeamFields(input);
  if (!result.valid) return { ok: false, error: firstTeamFieldError(result.errors) ?? 'Check the registration details' };
  return { ok: true, ...result.valid };
}

function validateRequester(requester: RegistrationRequestContact): string | null {
  if (!requester.name.trim()) return 'Captain name is required';
  if (!trimOptional(requester.email) && !trimOptional(requester.phone)) {
    return 'Captain email or phone is required';
  }
  return null;
}

function requestPath(tournamentId: string, requestId: string) {
  return `registrationRequests/${tournamentId}/${requestId}`;
}

function requestsFromSnapshot(value: unknown): Record<string, RegistrationRequest> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, RegistrationRequest>)
      .filter(([, request]) => request?.id && request?.tournamentId && request?.status)
  );
}

function registrationWindowError(tournamentId: string, now = Date.now()): string | null {
  const tournaments = useTournamentStore.getState().tournaments;
  const tournament = tournaments[tournamentId];
  // Unknown tournament (snapshot not loaded): defer to the server-side rules.
  if (!tournament) return null;
  const state = getRegistrationWindowState(
    { status: tournament.status, ...resolveRegistrationWindow(tournament, tournaments) },
    now
  );
  return registrationRejectionMessage(state);
}

function isPermissionDenied(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code ?? '').toLowerCase();
  const message = String((err as { message?: unknown })?.message ?? '').toLowerCase();
  return code.includes('permission_denied') || message.includes('permission_denied') || message.includes('permission denied');
}

async function writeRequest(request: RegistrationRequest): Promise<WriteResult> {
  const db = getFirebaseDatabase();
  if (!db) {
    return { ok: false, error: 'Firebase is not configured for public requests' };
  }

  try {
    await firebaseSet(
      ref(db, requestPath(request.tournamentId, request.id)),
      cleanForFirebase(request)
    );
    return { ok: true, id: request.id };
  } catch (err) {
    console.error('Failed to submit registration request:', err);
    if (isPermissionDenied(err)) {
      return { ok: false, error: 'Request could not be submitted. Please try again.', permissionDenied: true };
    }
    return { ok: false, error: 'Request could not be submitted. Please try again.' };
  }
}

async function updateRequestStatus(
  tournamentId: string,
  requestId: string,
  patch: Pick<RegistrationRequest, 'status' | 'updatedAt'> & Partial<RegistrationRequest>
): Promise<ResolutionResult> {
  const db = getFirebaseDatabase();
  if (!db) {
    return { ok: false, error: 'Firebase is not configured for public requests' };
  }

  try {
    await firebaseUpdate(ref(db, requestPath(tournamentId, requestId)), cleanForFirebase(patch) as Record<string, unknown>);
    return { ok: true };
  } catch (err) {
    console.error('Failed to resolve registration request:', err);
    return { ok: false, error: 'Request could not be updated. Please try again.' };
  }
}

const WRITE_CONFIRMATION_TIMEOUT_MS = 20_000;
const FRIENDLY_SUBMIT_ERROR = 'Could not submit right now. Please try again later.';
const CONTACT_ORGANIZER_TEAM = 'You are already registered in a team in this category. Contact the organizer if you want to change it.';
const CONTACT_ORGANIZER_SOLO = 'You are already on the list of players looking for a partner in this category. Contact the organizer if you want to change it.';

/** Submissions in flight (double tap / double submit guard), keyed by type, category and phone. */
const submissionsInFlight = new Set<string>();

function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** A category-style event is entered through one of its categories, never the parent. */
function categoryChoiceError(tournamentId: string): string | null {
  if (!tournamentId) return 'Please choose a category';
  const target = useTournamentStore.getState().tournaments[tournamentId];
  if (target && !target.parentTournamentId && target.tournyStyleEnabled && target.childTournamentIds?.length) {
    return 'Please choose a category';
  }
  return null;
}

/**
 * Duplicate rule for a single person (solo registration or partner interest) in ONE category:
 * the same phone/email may not already be in a team (pending/approved team request or active
 * pair) or waiting as a solo player. Public visitors only see their own device's requests;
 * organizers re-check when pairing.
 */
function personDuplicateError(
  tournamentId: string,
  contacts: ContactKeys,
  requests: Record<string, RegistrationRequest>
): string | null {
  for (const existing of Object.values(requests)) {
    if (existing.status !== 'pending' && existing.status !== 'approved') continue;
    if (requestIsTeamRegistration(existing)) {
      if (existing.tournamentId !== tournamentId) continue;
      if (sharedContact(contacts, teamRequestContacts(existing))) return CONTACT_ORGANIZER_TEAM;
    } else if (requestIsSolo(existing)) {
      if (soloCategoryId(existing) !== tournamentId) continue;
      if (sharedContact(contacts, personRequestContacts(existing))) {
        return existing.pairedPairId ? CONTACT_ORGANIZER_TEAM : CONTACT_ORGANIZER_SOLO;
      }
    }
  }
  for (const pair of Object.values(usePairStore.getState().pairs)) {
    if (pair.tournamentId !== tournamentId || pair.isActive === false) continue;
    if (sharedContact(contacts, pairContacts(pair))) return CONTACT_ORGANIZER_TEAM;
  }
  return null;
}

/**
 * Best-effort: right after a consenting solo request was accepted by the database, the visitor's
 * own client also creates the public "looking for a partner" entry, so the list does not depend
 * on an organizer browser being online. Same shape and key as the organizer publisher writes
 * (publicTournaments/{rootId}/seekingPartners/{requestId}); organizer clients keep owning every
 * later change (pairing, removal, move, window close). Never throws and never affects the
 * registration result; if the database rules do not allow it (yet) it fails silently.
 */
async function publishOwnSeekingEntry(request: SoloRegistrationRequest): Promise<void> {
  try {
    if (request.publicConsent !== true) return;
    const db = getFirebaseDatabase();
    if (!db) return;
    const tournaments = useTournamentStore.getState().tournaments;
    // Unknown tournament: we cannot tell which public snapshot it belongs to, so do not guess.
    if (!tournaments[request.tournamentId]) return;
    const entry = sanitizePublicSeekingPartner({
      id: request.id,
      categoryId: request.tournamentId,
      firstName: publicFirstName(request.player1.name),
      note: request.publicNote,
    });
    if (!entry) return;
    const rootId = getPublicRootTournamentId(tournaments, request.tournamentId);
    await firebaseSet(ref(db, `publicTournaments/${rootId}/seekingPartners/${request.id}`), entry);
  } catch (err) {
    console.warn('Could not publish the public partner listing (the organizer will publish it):', err);
  }
}

async function writeNewPersonRequest(request: SoloRegistrationRequest | PartnerInterestRequest): Promise<RequestResult> {
  // Offline: Firebase would queue the write silently; say so instead.
  if (isOffline()) return { ok: false, error: 'You seem to be offline. Please reconnect and try again.' };
  // Firebase only resolves `set` once the server has accepted the write. If it never answers
  // (flaky connection) say so instead of leaving the form spinning or showing a false success.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unconfirmed = new Promise<WriteResult>((resolve) => {
    timer = setTimeout(
      () => resolve({ ok: false, error: 'We could not confirm that your request was received. Please check your connection and try again.' }),
      WRITE_CONFIRMATION_TIMEOUT_MS
    );
  });
  const result = await Promise.race([writeRequest(request), unconfirmed]);
  if (timer) clearTimeout(timer);
  if (result.ok) return { ok: true, id: request.id };
  if (result.error.startsWith('We could not confirm')) return { ok: false, error: result.error };
  // Includes PERMISSION_DENIED while the new database rules are not deployed yet.
  return { ok: false, error: FRIENDLY_SUBMIT_ERROR };
}

export const useRegistrationRequestStore = create<RegistrationRequestState>()((set, get) => ({
  requests: {},
  loadedTournamentIds: {},

  setRequests: (requests) => set({ requests }),

  setRequestsForTournament: (tournamentId, requests) => set((state) => ({
    loadedTournamentIds: { ...state.loadedTournamentIds, [tournamentId]: true as const },
    requests: {
      ...Object.fromEntries(
        Object.entries(state.requests).filter(([, request]) => request.tournamentId !== tournamentId)
      ),
      ...requests,
    },
  })),

  submitTeamRegistrationRequest: async (input) => {
    const tournamentId = input.tournamentId.trim();
    if (!tournamentId) return { ok: false, error: 'Please choose a category' };
    const target = useTournamentStore.getState().tournaments[tournamentId];
    // A category-style event is entered through one of its categories, never the parent.
    if (target && !target.parentTournamentId && target.tournyStyleEnabled && target.childTournamentIds?.length) {
      return { ok: false, error: 'Please choose a category' };
    }
    const validated = validateTeamInput(input);
    if (!validated.ok) return { ok: false, error: validated.error };
    const { player1, player2 } = validated;
    if (input.paymentStatus !== 'paid' && input.paymentStatus !== 'unpaid') {
      return { ok: false, error: 'Please tell us whether you have paid the registration fee' };
    }

    // Best-effort window check. Firebase rules cannot compare against the server
    // clock for anonymous creates, so this client-side guard is the enforcement.
    const windowError = registrationWindowError(tournamentId);
    if (windowError) return { ok: false, error: windowError };

    // Duplicate contact check against every request and team this client can see, in the SAME
    // category only (the same people may enter a second category). Public visitors only see
    // their own device's requests; organizer clients see all and re-check on auto-accept.
    const candidate = {
      phones: [player1.phone, player2.phone],
      emails: [player1.email, player2.email],
    };
    for (const existing of Object.values(get().requests)) {
      if (existing.status !== 'pending' && existing.status !== 'approved') continue;
      // Already waiting for a partner in this category: a team entry would double-book them.
      if (requestIsSolo(existing) && soloCategoryId(existing) === tournamentId
        && sharedContact(candidate, personRequestContacts(existing))) {
        return { ok: false, error: CONTACT_ORGANIZER_SOLO };
      }
      if (!requestIsTeamRegistration(existing) || existing.tournamentId !== tournamentId) continue;
      const shared = sharedContact(candidate, teamRequestContacts(existing));
      if (shared) return { ok: false, error: DUPLICATE_CONTACT_MESSAGE[shared] };
    }
    for (const pair of Object.values(usePairStore.getState().pairs)) {
      if (pair.tournamentId !== tournamentId || pair.isActive === false) continue;
      const shared = sharedContact(candidate, pairContacts(pair));
      if (shared) return { ok: false, error: DUPLICATE_CONTACT_MESSAGE[shared] };
    }

    const player1Name = player1.name;
    const player2Name = player2.name;
    const now = new Date().toISOString();
    let request: TeamRegistrationRequest = {
      id: uuidv4(),
      tournamentId,
      type: 'team_registration',
      status: 'pending',
      teamName: `${player1Name} / ${player2Name}`,
      player1: { name: player1.name, phone: player1.phone, email: player1.email },
      player2: { name: player2.name, phone: player2.phone, email: player2.email },
      // The registrant is Player 1.
      requester: { name: player1.name, email: player1.email, phone: player1.phone },
      paymentStatus: input.paymentStatus,
      createdAt: now,
      updatedAt: now,
    };

    let result = await writeRequest(request);
    if (!result.ok && 'permissionDenied' in result) {
      // Database rules that predate the paymentStatus field reject it. Retry once with the
      // answer carried in the (always allowed) note so the app works with old and new rules.
      const { paymentStatus, ...rest } = request;
      request = { ...rest, note: paymentNote(paymentStatus ?? 'unpaid') } as TeamRegistrationRequest;
      result = await writeRequest(request);
    }
    if (result.ok) {
      set((state) => ({ requests: { ...state.requests, [request.id]: request } }));
      return { ok: true, id: request.id };
    }
    return { ok: false, error: result.error };
  },

  submitCheckInRequest: async (input) => {
    if (!input.tournamentId.trim()) return { ok: false, error: 'Tournament is required' };
    if (!input.pairId.trim()) return { ok: false, error: 'Team is required' };
    if (!input.teamName.trim()) return { ok: false, error: 'Team name is required' };
    const requesterError = validateRequester(input.requester);
    if (requesterError) return { ok: false, error: requesterError };

    const now = new Date().toISOString();
    const request: CheckInRegistrationRequest = {
      id: uuidv4(),
      tournamentId: input.tournamentId.trim(),
      type: 'check_in',
      status: 'pending',
      pairId: input.pairId.trim(),
      teamName: input.teamName.trim(),
      requester: normalizeContact(input.requester),
      ...(trimOptional(input.note) ? { note: trimOptional(input.note) } : {}),
      createdAt: now,
      updatedAt: now,
    };

    const result = await writeRequest(request);
    if (result.ok) {
      set((state) => ({ requests: { ...state.requests, [request.id]: request } }));
      return { ok: true, id: request.id };
    }
    return { ok: false, error: result.error };
  },

  submitSoloRegistrationRequest: async (input) => {
    const tournamentId = (input.tournamentId || '').trim();
    const categoryError = categoryChoiceError(tournamentId);
    if (categoryError) return { ok: false, error: categoryError };
    const validated = validateSoloFields(input.player);
    if (!validated.valid) {
      return { ok: false, error: validated.errors.name || validated.errors.phone || validated.errors.email || 'Check your details' };
    }
    const player = validated.valid;
    if (input.paymentStatus !== 'paid' && input.paymentStatus !== 'unpaid') {
      return { ok: false, error: 'Please tell us whether you have paid the registration fee' };
    }
    const consent = input.publicConsent === true;
    const note = validatePublicNote(input.publicNote);
    if (!note.ok) return { ok: false, error: note.error };

    const windowError = registrationWindowError(tournamentId);
    if (windowError) return { ok: false, error: windowError };

    const contacts: ContactKeys = { phones: [player.phone], emails: [player.email] };
    const duplicate = personDuplicateError(tournamentId, contacts, get().requests);
    if (duplicate) return { ok: false, error: duplicate };

    const guardKey = `solo:${tournamentId}:${player.phone}`;
    if (submissionsInFlight.has(guardKey)) return { ok: false, error: 'Your request is already being sent' };
    submissionsInFlight.add(guardKey);
    try {
      const now = new Date().toISOString();
      const request: SoloRegistrationRequest = {
        id: uuidv4(),
        tournamentId,
        type: 'solo_registration',
        status: 'pending',
        teamName: player.name,
        player1: { name: player.name, phone: player.phone, email: player.email },
        requester: { name: player.name, email: player.email, phone: player.phone },
        paymentStatus: input.paymentStatus,
        publicConsent: consent,
        // A public note only makes sense (and is only ever published) with consent.
        ...(consent && note.note ? { publicNote: note.note } : {}),
        createdAt: now,
        updatedAt: now,
      };
      const result = await writeNewPersonRequest(request);
      if (result.ok) {
        set((state) => ({ requests: { ...state.requests, [request.id]: request } }));
        if (consent) void publishOwnSeekingEntry(request);
      }
      return result;
    } finally {
      submissionsInFlight.delete(guardKey);
    }
  },

  submitPartnerInterestRequest: async (input) => {
    const tournamentId = (input.tournamentId || '').trim();
    const targetSoloId = (input.targetSoloId || '').trim();
    const categoryError = categoryChoiceError(tournamentId);
    if (categoryError) return { ok: false, error: categoryError };
    if (!targetSoloId) return { ok: false, error: 'Choose the player you want to team up with' };
    const validated = validateSoloFields(input.requester);
    if (!validated.valid) {
      return { ok: false, error: validated.errors.name || validated.errors.phone || validated.errors.email || 'Check your details' };
    }
    const person = validated.valid;
    if (input.paymentStatus !== 'paid' && input.paymentStatus !== 'unpaid') {
      return { ok: false, error: 'Please tell us whether you have paid the registration fee' };
    }

    // The target must still be listed. Visitors see the public list; organizers see the request.
    const published = useSeekingPartnersStore.getState();
    const listed = published.partners[targetSoloId];
    if (listed && listed.categoryId !== tournamentId) {
      return { ok: false, error: 'Team-up requests must be in the same category as the player' };
    }
    if (!listed && published.loaded) {
      return { ok: false, error: 'This player is no longer looking for a partner' };
    }
    const target = get().requests[targetSoloId];
    if (target && (!requestIsSolo(target) || target.pairedPairId || target.status === 'rejected')) {
      return { ok: false, error: 'This player is no longer looking for a partner' };
    }

    const windowError = registrationWindowError(tournamentId);
    if (windowError) return { ok: false, error: windowError };

    const contacts: ContactKeys = { phones: [person.phone], emails: [person.email] };
    // Same phone/email already asking for this player (rate limit by duplicate).
    for (const existing of Object.values(get().requests)) {
      if (!requestIsPartnerInterest(existing) || existing.targetSoloId !== targetSoloId) continue;
      if (existing.status !== 'pending') continue;
      if (sharedContact(contacts, personRequestContacts(existing))) {
        return { ok: false, error: 'You have already sent a request to this player. The organizer will get back to you.' };
      }
    }
    const duplicate = personDuplicateError(tournamentId, contacts, get().requests);
    if (duplicate) return { ok: false, error: duplicate };

    const guardKey = `interest:${targetSoloId}:${person.phone}`;
    if (submissionsInFlight.has(guardKey)) return { ok: false, error: 'Your request is already being sent' };
    submissionsInFlight.add(guardKey);
    try {
      const now = new Date().toISOString();
      const request: PartnerInterestRequest = {
        id: uuidv4(),
        tournamentId,
        type: 'partner_interest',
        status: 'pending',
        teamName: person.name,
        targetSoloId,
        requester: { name: person.name, email: person.email, phone: person.phone },
        paymentStatus: input.paymentStatus,
        createdAt: now,
        updatedAt: now,
      };
      const result = await writeNewPersonRequest(request);
      if (result.ok) set((state) => ({ requests: { ...state.requests, [request.id]: request } }));
      return result;
    } finally {
      submissionsInFlight.delete(guardKey);
    }
  },

  markRequestPaired: async (tournamentId, requestId, pairId, resolvedBy) => {
    const now = new Date().toISOString();
    const patch = {
      status: 'approved' as const,
      pairedPairId: pairId,
      resolvedAt: now,
      resolvedBy,
      updatedAt: now,
    };
    const result = await updateRequestStatus(tournamentId, requestId, patch);
    if (result.ok) {
      const existing = get().requests[requestId];
      if (existing) set((state) => ({ requests: { ...state.requests, [requestId]: { ...existing, ...patch } as RegistrationRequest } }));
    }
    return result;
  },

  moveSoloToCategory: async (tournamentId, requestId, categoryId) => {
    const existing = get().requests[requestId];
    if (!existing || !requestIsSolo(existing)) return { ok: false, error: 'This player is no longer on the list' };
    if (existing.pairedPairId || existing.status === 'rejected') {
      return { ok: false, error: 'This player is no longer waiting for a partner' };
    }
    const patch = { categoryId, status: existing.status, updatedAt: new Date().toISOString() };
    const result = await updateRequestStatus(tournamentId, requestId, patch);
    if (result.ok) set((state) => ({ requests: { ...state.requests, [requestId]: { ...existing, ...patch } } }));
    return result;
  },

  setRequestPayment: async (tournamentId, requestId, status) => {
    const existing = get().requests[requestId];
    if (!existing || existing.type === 'check_in') return { ok: false, error: 'This request no longer exists' };
    const patch = {
      paymentStatus: status,
      paymentConfirmed: status === 'paid',
      status: existing.status,
      updatedAt: new Date().toISOString(),
    };
    set((state) => ({ requests: { ...state.requests, [requestId]: { ...existing, ...patch } as RegistrationRequest } }));
    const result = await updateRequestStatus(tournamentId, requestId, patch);
    if (!result.ok) {
      // Roll back only if nothing newer changed this request in the meantime.
      const current = get().requests[requestId];
      if (current && current.updatedAt === patch.updatedAt) {
        set((state) => ({ requests: { ...state.requests, [requestId]: existing } }));
      }
    }
    return result;
  },

  approveRegistrationRequest: async (tournamentId, requestId, resolvedBy) => {
    const now = new Date().toISOString();
    const patch = {
      status: 'approved' as const,
      resolvedAt: now,
      resolvedBy,
      updatedAt: now,
    };
    const result = await updateRequestStatus(tournamentId, requestId, patch);
    if (result.ok) {
      const existing = get().requests[requestId];
      if (existing) set((state) => ({ requests: { ...state.requests, [requestId]: { ...existing, ...patch } } }));
    }
    return result;
  },

  rejectRegistrationRequest: async (tournamentId, requestId, resolvedBy, reason) => {
    const now = new Date().toISOString();
    const patch = {
      status: 'rejected' as const,
      resolvedAt: now,
      resolvedBy,
      ...(trimOptional(reason) ? { rejectionReason: trimOptional(reason) } : {}),
      updatedAt: now,
    };
    const result = await updateRequestStatus(tournamentId, requestId, patch);
    if (result.ok) {
      const existing = get().requests[requestId];
      if (existing) set((state) => ({ requests: { ...state.requests, [requestId]: { ...existing, ...patch } } }));
    }
    return result;
  },
}));

export function subscribeToRegistrationRequests(
  tournamentId: string,
  callback: (requests: RegistrationRequest[]) => void
): () => void {
  const db = getFirebaseDatabase();
  if (!db || !tournamentId) return () => {};

  const requestsRef = ref(db, `registrationRequests/${tournamentId}`);
  const unsubscribe = onValue(
    requestsRef,
    (snap) => {
      const requests = requestsFromSnapshot(snap.val());
      useRegistrationRequestStore.getState().setRequestsForTournament(tournamentId, requests);
      callback(Object.values(requests).sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
    },
    (err) => {
      console.error('Failed to subscribe to registration requests:', err);
      callback([]);
    }
  );

  return unsubscribe;
}
