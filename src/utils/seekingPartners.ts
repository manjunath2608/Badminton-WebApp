import type { PublicSeekingPartner, RegistrationRequest } from '../types/registrationRequest';
import type { Tournament } from '../types';
import { isCategoryOpenForRegistration } from './registrationCategories';
import { PUBLIC_NOTE_MAX_LENGTH, noteLooksLikeContact, publicFirstName } from './registrationForm';
import { soloCategoryId } from './registrationContacts';

/**
 * The public "players looking for a partner" list.
 *
 * PRIVACY: this is the ONLY place organizer data about solo players is turned into something
 * public. The output type has four fields (id, categoryId, firstName, note) and every field is
 * rebuilt from scratch, never copied from the request. Phone, email, surname, payment status
 * and the organizer's own notes can therefore not leak, whatever the request contains.
 */

/** Only players who ticked the consent box, are unpaired (pending or accepted), and whose category is still open. */
export function buildSeekingPartners(
  requests: Record<string, RegistrationRequest>,
  tournaments: Record<string, Tournament>,
  now: number
): PublicSeekingPartner[] {
  const result: PublicSeekingPartner[] = [];
  for (const request of Object.values(requests)) {
    if (request.type !== 'solo_registration') continue;
    if (request.publicConsent !== true) continue;
    // Unpaired and not removed: pending requests are listed straight away (the visitor's own client
    // publishes them, see publishOwnSeekingEntry); paired and rejected players never appear.
    if ((request.status !== 'approved' && request.status !== 'pending') || request.pairedPairId) continue;
    const categoryId = soloCategoryId(request);
    const category = tournaments[categoryId];
    if (!category || !isCategoryOpenForRegistration(category, tournaments, now)) continue;
    const firstName = publicFirstName(request.player1?.name);
    if (!firstName) continue;
    const note = (request.publicNote ?? '').trim();
    const safeNote = note && note.length <= PUBLIC_NOTE_MAX_LENGTH && !noteLooksLikeContact(note) ? note : '';
    result.push({
      id: request.id,
      categoryId,
      firstName,
      ...(safeNote ? { note: safeNote } : {}),
    });
  }
  return result.sort((a, b) => a.firstName.localeCompare(b.firstName) || a.id.localeCompare(b.id));
}

/** Rebuild a public item from untrusted snapshot data (also used when reading the snapshot). */
export function sanitizePublicSeekingPartner(value: unknown): PublicSeekingPartner | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string' || typeof raw.categoryId !== 'string' || typeof raw.firstName !== 'string') return null;
  const firstName = publicFirstName(raw.firstName);
  if (!raw.id || !raw.categoryId || !firstName) return null;
  const note = typeof raw.note === 'string' ? raw.note.trim() : '';
  return {
    id: raw.id,
    categoryId: raw.categoryId,
    firstName,
    ...(note && note.length <= PUBLIC_NOTE_MAX_LENGTH && !noteLooksLikeContact(note) ? { note } : {}),
  };
}

export function sanitizePublicSeekingPartners(value: unknown): Record<string, PublicSeekingPartner> {
  if (!value || typeof value !== 'object') return {};
  const result: Record<string, PublicSeekingPartner> = {};
  for (const item of Object.values(value as Record<string, unknown>)) {
    const clean = sanitizePublicSeekingPartner(item);
    if (clean) result[clean.id] = clean;
  }
  return result;
}

/** Tournament ids a public snapshot covers: the tournament plus its categories. */
export function snapshotScopeIds(snapshotId: string, tournaments: Record<string, Tournament>): string[] {
  const root = tournaments[snapshotId];
  if (!root) return [];
  const ids = new Set<string>([snapshotId, ...(root.childTournamentIds || [])]);
  Object.values(tournaments).forEach((candidate) => {
    if (candidate.parentTournamentId === snapshotId) ids.add(candidate.id);
  });
  return Array.from(ids).filter((id) => !!tournaments[id]);
}

/**
 * Seeking-partner lists per public snapshot id. A snapshot only gets an entry when this
 * client has loaded the registration requests of every category it covers; otherwise the list
 * is unknown and must not be published (it would erase a good list with an empty one).
 */
export function seekingPartnersForSnapshots(
  snapshotIds: Iterable<string>,
  tournaments: Record<string, Tournament>,
  requests: Record<string, RegistrationRequest>,
  loadedTournamentIds: Record<string, true>,
  now: number
): Record<string, PublicSeekingPartner[]> {
  const all = buildSeekingPartners(requests, tournaments, now);
  const result: Record<string, PublicSeekingPartner[]> = {};
  for (const snapshotId of snapshotIds) {
    const scope = snapshotScopeIds(snapshotId, tournaments);
    if (scope.length === 0 || !scope.every((id) => loadedTournamentIds[id])) continue;
    const scopeSet = new Set(scope);
    result[snapshotId] = all.filter((partner) => scopeSet.has(partner.categoryId));
  }
  return result;
}

/**
 * Snapshot writes replace the whole `publicTournaments/{id}` node. For a snapshot whose
 * seeking-partner list is unknown to this client, write the other children one by one instead,
 * so a previously published list survives.
 */
export function preserveUnknownSeekingPartners(
  updates: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(updates)) {
    const isSnapshotRoot = /^publicTournaments\/[^/]+$/.test(path);
    if (isSnapshotRoot && value && typeof value === 'object' && !('seekingPartners' in value)) {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        result[`${path}/${key}`] = child;
      }
    } else {
      result[path] = value;
    }
  }
  return result;
}

/** Remove the seeking-partner list from snapshot writes (used when the rules reject it). */
export function withoutSeekingPartners(updates: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [path, value] of Object.entries(updates)) {
    // Whole-list writes and per-child delta writes alike.
    if (path.endsWith('/seekingPartners') || path.includes('/seekingPartners/')) continue;
    if (/^publicTournaments\/[^/]+$/.test(path) && value && typeof value === 'object' && 'seekingPartners' in value) {
      const { seekingPartners: _drop, ...rest } = value as Record<string, unknown>;
      void _drop;
      result[path] = rest;
    } else {
      result[path] = value;
    }
  }
  return result;
}
