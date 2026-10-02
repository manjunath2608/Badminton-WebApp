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
import { normalizeSwedishMobile } from '../utils/swedishPhone';
import { validateEmail } from '../utils/email';
import { paymentNote } from '../utils/payment';
import { normalizePlayerName } from '../utils/pairs';
import {
  DUPLICATE_CONTACT_MESSAGE,
  requestIsTeamRegistration,
  sharedContact,
  teamRequestContacts,
} from '../utils/registrationContacts';
import type {
  CheckInRegistrationRequest,
  CheckInRegistrationRequestInput,
  RegistrationRequest,
  RegistrationRequestContact,
  TeamRegistrationRequest,
  TeamRegistrationRequestInput,
} from '../types/registrationRequest';

type RequestResult = { ok: true; id: string } | { ok: false; error: string };
type WriteResult = RequestResult | { ok: false; error: string; permissionDenied: true };
type ResolutionResult = { ok: true } | { ok: false; error: string };

interface RegistrationRequestState {
  requests: Record<string, RegistrationRequest>;
  setRequests: (requests: Record<string, RegistrationRequest>) => void;
  /** Replace only one tournament's requests so several subscriptions can coexist. */
  setRequestsForTournament: (tournamentId: string, requests: Record<string, RegistrationRequest>) => void;
  submitTeamRegistrationRequest: (input: TeamRegistrationRequestInput) => Promise<RequestResult>;
  submitCheckInRequest: (input: CheckInRegistrationRequestInput) => Promise<RequestResult>;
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

export const useRegistrationRequestStore = create<RegistrationRequestState>()((set, get) => ({
  requests: {},

  setRequests: (requests) => set({ requests }),

  setRequestsForTournament: (tournamentId, requests) => set((state) => ({
    requests: {
      ...Object.fromEntries(
        Object.entries(state.requests).filter(([, request]) => request.tournamentId !== tournamentId)
      ),
      ...requests,
    },
  })),

  submitTeamRegistrationRequest: async (input) => {
    const tournamentId = input.tournamentId.trim();
    if (!tournamentId) return { ok: false, error: 'Tournament is required' };
    const player1Name = input.player1.name.trim().replace(/\s+/g, ' ');
    const player2Name = input.player2.name.trim().replace(/\s+/g, ' ');
    if (!player1Name) return { ok: false, error: 'Player 1 name is required' };
    if (!player2Name) return { ok: false, error: 'Player 2 name is required' };
    if (normalizePlayerName(player1Name) === normalizePlayerName(player2Name)) {
      return { ok: false, error: 'Player 2 must be a different player' };
    }
    const phone = normalizeSwedishMobile(input.whatsapp);
    if (!phone.ok) return { ok: false, error: phone.error };
    const email = validateEmail(input.email);
    if (!email.ok) return { ok: false, error: email.error };
    if (input.paymentStatus !== 'paid' && input.paymentStatus !== 'unpaid') {
      return { ok: false, error: 'Please tell us whether you have paid the registration fee' };
    }

    // Best-effort window check. Firebase rules cannot compare against the server
    // clock for anonymous creates, so this client-side guard is the enforcement.
    const windowError = registrationWindowError(tournamentId);
    if (windowError) return { ok: false, error: windowError };

    // Duplicate contact check against every request this client can see (public visitors only
    // see their own device's requests; organizer clients see all and re-check on auto-accept).
    const candidate = { phones: [phone.e164], emails: [email.email] };
    for (const existing of Object.values(get().requests)) {
      if (!requestIsTeamRegistration(existing) || existing.tournamentId !== tournamentId) continue;
      if (existing.status !== 'pending' && existing.status !== 'approved') continue;
      const shared = sharedContact(candidate, teamRequestContacts(existing));
      if (shared) return { ok: false, error: DUPLICATE_CONTACT_MESSAGE[shared] };
    }

    const now = new Date().toISOString();
    let request: TeamRegistrationRequest = {
      id: uuidv4(),
      tournamentId,
      type: 'team_registration',
      status: 'pending',
      teamName: `${player1Name} / ${player2Name}`,
      player1: { name: player1Name },
      player2: { name: player2Name },
      requester: { name: player1Name, email: email.email, phone: phone.e164 },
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
