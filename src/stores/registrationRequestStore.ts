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
import type {
  CheckInRegistrationRequest,
  CheckInRegistrationRequestInput,
  RegistrationRequest,
  RegistrationRequestContact,
  RegistrationRequestPlayer,
  TeamRegistrationRequest,
  TeamRegistrationRequestInput,
} from '../types/registrationRequest';

type RequestResult = { ok: true; id: string } | { ok: false; error: string };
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

function normalizePlayer(player: RegistrationRequestPlayer): RegistrationRequestPlayer {
  return {
    name: player.name.trim(),
    ...(trimOptional(player.email) ? { email: trimOptional(player.email) } : {}),
    ...(trimOptional(player.phone) ? { phone: trimOptional(player.phone) } : {}),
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

async function writeRequest(request: RegistrationRequest): Promise<RequestResult> {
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
    if (!input.tournamentId.trim()) return { ok: false, error: 'Tournament is required' };
    if (!input.teamName.trim()) return { ok: false, error: 'Team name is required' };
    if (!input.player1.name.trim()) return { ok: false, error: 'Player 1 name is required' };
    if (!input.player2.name.trim()) return { ok: false, error: 'Player 2 name is required' };
    if (input.player1.name.trim().toLowerCase() === input.player2.name.trim().toLowerCase()) {
      return { ok: false, error: 'Player 2 must be a different player' };
    }
    const requesterError = validateRequester(input.requester);
    if (requesterError) return { ok: false, error: requesterError };

    // Best-effort window check. Firebase rules cannot compare against the server
    // clock for anonymous creates, so this client-side guard is the enforcement.
    const windowError = registrationWindowError(input.tournamentId.trim());
    if (windowError) return { ok: false, error: windowError };

    const now = new Date().toISOString();
    const request: TeamRegistrationRequest = {
      id: uuidv4(),
      tournamentId: input.tournamentId.trim(),
      type: 'team_registration',
      status: 'pending',
      teamName: input.teamName.trim(),
      player1: normalizePlayer(input.player1),
      player2: normalizePlayer(input.player2),
      requester: normalizeContact(input.requester),
      ...(input.skillLevel ? { skillLevel: input.skillLevel } : {}),
      ...(trimOptional(input.note) ? { note: trimOptional(input.note) } : {}),
      createdAt: now,
      updatedAt: now,
    };

    const result = await writeRequest(request);
    if (result.ok) {
      set((state) => ({ requests: { ...state.requests, [request.id]: request } }));
    }
    return result;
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
