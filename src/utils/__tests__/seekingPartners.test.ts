import { describe, expect, it } from 'vitest';
import type { Pair, RegistrationRequest, Tournament } from '../../types';
import type { SoloRegistrationRequest } from '../../types/registrationRequest';
import {
  buildSeekingPartners,
  preserveUnknownSeekingPartners,
  sanitizePublicSeekingPartners,
  seekingPartnersForSnapshots,
  snapshotScopeIds,
  withoutSeekingPartners,
} from '../seekingPartners';
import { buildPublicTournamentSnapshot, buildPublicTournamentSnapshotUpdates } from '../publicTournamentSnapshot';
import { noteLooksLikeContact, publicFirstName, validatePublicNote } from '../registrationForm';

const NOW = Date.parse('2026-05-01T12:00:00.000Z');

function tournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

const tournaments: Record<string, Tournament> = {
  root: tournament({ id: 'root', childTournamentIds: ['cat-a', 'cat-b'], tournyStyleEnabled: true }),
  'cat-a': tournament({ id: 'cat-a', parentTournamentId: 'root', categoryLabel: 'Open A' }),
  'cat-b': tournament({ id: 'cat-b', parentTournamentId: 'root', categoryLabel: 'Open B' }),
};

function solo(overrides: Partial<SoloRegistrationRequest> = {}): SoloRegistrationRequest {
  return {
    id: 'solo-1',
    tournamentId: 'cat-a',
    type: 'solo_registration',
    status: 'approved',
    teamName: 'Alice Andersson',
    player1: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice.secret@example.com' },
    requester: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice.secret@example.com' },
    paymentStatus: 'paid',
    publicConsent: true,
    publicNote: 'intermediate, evenings',
    createdAt: '2026-04-20T08:00:00.000Z',
    updatedAt: '2026-04-20T08:00:00.000Z',
    ...overrides,
  };
}

function record(...requests: RegistrationRequest[]) {
  return Object.fromEntries(requests.map((request) => [request.id, request]));
}

describe('buildSeekingPartners (public list)', () => {
  it('publishes only id, category, first name and note', () => {
    const list = buildSeekingPartners(record(solo()), tournaments, NOW);
    expect(list).toEqual([{ id: 'solo-1', categoryId: 'cat-a', firstName: 'Alice', note: 'intermediate, evenings' }]);
  });

  it('never leaks phone, email, surname, payment status or organizer data (full snapshot JSON)', () => {
    const requests = record(
      solo({ rejectionReason: 'internal organizer remark', resolvedBy: 'organizer-uid' }),
      solo({
        id: 'solo-2', teamName: 'Bob Berglund',
        player1: { name: 'Bob Berglund', phone: '+46729876543', email: 'bob.secret@example.com' },
        requester: { name: 'Bob Berglund', phone: '+46729876543', email: 'bob.secret@example.com' },
        paymentStatus: 'unpaid', publicNote: undefined,
      })
    );
    const partners = buildSeekingPartners(requests, tournaments, NOW);
    const snapshot = buildPublicTournamentSnapshot('root', tournaments, {}, {}, {}, {}, {}, '2026-05-01T12:00:00.000Z', partners);
    const json = JSON.stringify(snapshot);
    expect(json).toContain('Alice');
    expect(json).toContain('Bob');
    for (const secret of [
      '+46701234567', '0701234567', 'alice.secret', 'Andersson', '+46729876543', 'bob.secret', 'Berglund',
      'paymentStatus', 'unpaid', 'paid', 'internal organizer remark', 'organizer-uid', 'phone', 'email',
    ]) {
      expect(json).not.toContain(secret);
    }
    expect(Object.values(snapshot!.seekingPartners!).every((entry) => Object.keys(entry).every((key) => ['id', 'categoryId', 'firstName', 'note'].includes(key)))).toBe(true);
  });

  it('excludes players who did not consent', () => {
    const list = buildSeekingPartners(record(solo({ publicConsent: false })), tournaments, NOW);
    expect(list).toEqual([]);
  });

  it('lists pending and accepted players but excludes paired and removed ones, so they disappear when paired or removed', () => {
    expect(buildSeekingPartners(record(solo({ status: 'pending' })), tournaments, NOW)).toHaveLength(1);
    expect(buildSeekingPartners(record(solo({ pairedPairId: 'solo-a_b' })), tournaments, NOW)).toEqual([]);
    expect(buildSeekingPartners(record(solo({ status: 'rejected' })), tournaments, NOW)).toEqual([]);
    expect(buildSeekingPartners(record(solo()), tournaments, NOW)).toHaveLength(1);
  });

  it('is hidden once the registration window closes or the category leaves registration', () => {
    const closedByDeadline = {
      ...tournaments,
      root: { ...tournaments.root, registrationDeadlineAt: '2026-05-01T10:00:00.000Z' },
    };
    expect(buildSeekingPartners(record(solo()), closedByDeadline, NOW)).toEqual([]);
    const started = { ...tournaments, 'cat-a': { ...tournaments['cat-a'], status: 'group_stage' as const } };
    expect(buildSeekingPartners(record(solo()), started, NOW)).toEqual([]);
  });

  it('follows an organizer move to another category', () => {
    const list = buildSeekingPartners(record(solo({ categoryId: 'cat-b' })), tournaments, NOW);
    expect(list[0].categoryId).toBe('cat-b');
  });

  it('drops a note that contains contact details, and never lists team or interest requests', () => {
    expect(buildSeekingPartners(record(solo({ publicNote: 'call 070 123 45 67' })), tournaments, NOW)[0].note).toBeUndefined();
    expect(buildSeekingPartners(record(solo({ publicNote: 'mail me a@b.se' })), tournaments, NOW)[0].note).toBeUndefined();
    const team: RegistrationRequest = {
      id: 't', tournamentId: 'cat-a', type: 'team_registration', status: 'approved', teamName: 'A / B',
      player1: { name: 'A' }, player2: { name: 'B' }, requester: { name: 'A', email: 'a@x.se' }, createdAt: '', updatedAt: '',
    };
    expect(buildSeekingPartners(record(team), tournaments, NOW)).toEqual([]);
  });

  it('uses the first given name only, whatever the request contains', () => {
    expect(publicFirstName('  Anna   Maria Svensson ')).toBe('Anna');
    const list = buildSeekingPartners(record(solo({ player1: { name: 'Lars Åberg-Nilsson' } })), tournaments, NOW);
    expect(list[0].firstName).toBe('Lars');
  });
});

describe('public snapshot with seekingPartners', () => {
  const partners = [{ id: 'solo-1', categoryId: 'cat-a', firstName: 'Alice' }];

  it('rebuilds items field by field and keeps only categories of that snapshot', () => {
    const dirty = [
      { id: 'solo-1', categoryId: 'cat-a', firstName: 'Alice', phone: '+46701234567', email: 'a@x.se', paymentStatus: 'paid' },
      { id: 'solo-9', categoryId: 'elsewhere', firstName: 'Zed' },
    ] as never;
    const snapshot = buildPublicTournamentSnapshot('root', tournaments, {}, {}, {}, {}, {}, 'now', dirty);
    expect(snapshot!.seekingPartners).toEqual({ 'solo-1': { id: 'solo-1', categoryId: 'cat-a', firstName: 'Alice' } });
  });

  it('omits the field when the publisher does not know the list (so it is preserved, not erased)', () => {
    const snapshot = buildPublicTournamentSnapshot('root', tournaments, {}, {}, {}, {}, {}, 'now');
    expect('seekingPartners' in snapshot!).toBe(false);
  });

  it('threads per-snapshot lists through buildPublicTournamentSnapshotUpdates', () => {
    const updates = buildPublicTournamentSnapshotUpdates({
      tournamentIds: ['root'], tournaments, pairs: {} as Record<string, Pair>, matches: {}, groups: {}, courts: {}, announcements: {},
      seekingPartners: { root: partners },
    });
    expect(updates['publicTournaments/root']?.seekingPartners).toHaveProperty('solo-1');
  });

  it('preserveUnknownSeekingPartners writes children so an existing list survives; known (even empty) lists replace', () => {
    const updates = buildPublicTournamentSnapshotUpdates({
      tournamentIds: ['root', 'cat-a'], tournaments, pairs: {}, matches: {}, groups: {}, courts: {}, announcements: {},
      seekingPartners: { root: [] },
    });
    const outgoing = preserveUnknownSeekingPartners(updates as Record<string, unknown>);
    expect(outgoing['publicTournaments/root']).toBeDefined(); // known (empty): whole node replaced, list cleared
    expect(outgoing['publicTournaments/cat-a']).toBeUndefined();
    expect(Object.keys(outgoing)).toContain('publicTournaments/cat-a/tournaments');
    expect(Object.keys(outgoing)).not.toContain('publicTournaments/cat-a/seekingPartners');
  });

  it('withoutSeekingPartners removes the list so old database rules still accept the snapshot', () => {
    const stripped = withoutSeekingPartners({
      'publicTournaments/root': { tournaments: {}, updatedAt: 'x', seekingPartners: { a: {} } },
      'publicTournaments/cat-a/seekingPartners': { a: {} },
      'publicTournaments/cat-a/pairs': {},
    });
    expect(JSON.stringify(stripped)).not.toContain('seekingPartners');
    expect(stripped['publicTournaments/cat-a/pairs']).toEqual({});
  });
});

describe('seekingPartnersForSnapshots', () => {
  it('only produces a list for snapshots whose requests are fully loaded', () => {
    const requests = record(solo());
    const none = seekingPartnersForSnapshots(['root'], tournaments, requests, {}, NOW);
    expect(none).toEqual({});
    const partial = seekingPartnersForSnapshots(['root'], tournaments, requests, { root: true, 'cat-a': true }, NOW);
    expect(partial).toEqual({});
    const full = seekingPartnersForSnapshots(['root', 'cat-a', 'cat-b'], tournaments, requests, { root: true, 'cat-a': true, 'cat-b': true }, NOW);
    expect(full.root).toHaveLength(1);
    expect(full['cat-a']).toHaveLength(1);
    expect(full['cat-b']).toEqual([]);
  });

  it('snapshotScopeIds covers the tournament and its categories', () => {
    expect(snapshotScopeIds('root', tournaments).sort()).toEqual(['cat-a', 'cat-b', 'root']);
    expect(snapshotScopeIds('cat-a', tournaments)).toEqual(['cat-a']);
  });

  it('sanitizePublicSeekingPartners drops malformed and contact-bearing data from a received snapshot', () => {
    const result = sanitizePublicSeekingPartners({
      ok: { id: 'ok', categoryId: 'c', firstName: 'Eva', note: 'evenings', phone: '+46701234567' },
      bad: { id: 'bad', firstName: 'NoCategory' },
      leaky: { id: 'leaky', categoryId: 'c', firstName: 'Kim', note: 'text me 070 123 45 67' },
    });
    expect(result.ok).toEqual({ id: 'ok', categoryId: 'c', firstName: 'Eva', note: 'evenings' });
    expect(result.bad).toBeUndefined();
    expect(result.leaky.note).toBeUndefined();
  });
});

describe('public note validation', () => {
  it('trims, caps at 80 and rejects contact details', () => {
    expect(validatePublicNote('  intermediate,   evenings ')).toEqual({ ok: true, note: 'intermediate, evenings' });
    expect(validatePublicNote('')).toEqual({ ok: true, note: undefined });
    expect(validatePublicNote('x'.repeat(81)).ok).toBe(false);
    expect(validatePublicNote('x'.repeat(80)).ok).toBe(true);
    expect(noteLooksLikeContact('write to anna@example.com')).toBe(true);
    expect(noteLooksLikeContact('+46 70 123 45 67')).toBe(true);
    expect(noteLooksLikeContact('see wa.me/46701234567')).toBe(true);
    expect(noteLooksLikeContact('beginner, weekends, 2 sets')).toBe(false);
  });
});
