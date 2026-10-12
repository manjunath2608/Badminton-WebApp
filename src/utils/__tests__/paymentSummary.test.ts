import { describe, expect, it } from 'vitest';
import type { Pair, Tournament } from '../../types';
import type { PartnerInterestRequest, RegistrationRequest, SoloRegistrationRequest, TeamRegistrationRequest } from '../../types/registrationRequest';
import { buildPaymentSummary, feePerTeamFor } from '../paymentSummary';
import { requestPaymentStateOf } from '../payment';

const now = '2026-05-01T10:00:00.000Z';

function tournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

// Default fee 300 SEK per team; category "adv" overrides to 500.
const tournaments: Record<string, Tournament> = {
  root: tournament({
    id: 'root', tournyStyleEnabled: true, childTournamentIds: ['cat-a', 'cat-b'],
    registrationInfo: { entryFeePerTeam: 300, categoryFees: { adv: 500 } },
  } as Partial<Tournament>),
  'cat-a': tournament({ id: 'cat-a', parentTournamentId: 'root', categoryId: 'open' }),
  'cat-b': tournament({ id: 'cat-b', parentTournamentId: 'root', categoryId: 'adv' }),
  plain: tournament({ id: 'plain' }),
};
const feeOf = (id: string) => feePerTeamFor(tournaments, id);

function pair(id: string, tournamentId: string, overrides: Partial<Pair> = {}): Pair {
  return {
    id, teamName: id, tournamentId, isActive: true, createdAt: now,
    player1: { id: `${id}-1`, name: `${id} one`, phone: `+4670000${id.length}001`, email: `${id}1@example.com` },
    player2: { id: `${id}-2`, name: `${id} two`, email: `${id}2@example.com` },
    ...overrides,
  };
}
function solo(id: string, tournamentId: string, overrides: Partial<SoloRegistrationRequest> = {}): SoloRegistrationRequest {
  return {
    id, tournamentId, type: 'solo_registration', status: 'approved', teamName: id,
    player1: { name: id, email: `${id}@example.com` }, requester: { name: id, email: `${id}@example.com` },
    paymentStatus: 'unpaid', publicConsent: false, createdAt: now, updatedAt: now, ...overrides,
  };
}
function team(id: string, tournamentId: string, overrides: Partial<TeamRegistrationRequest> = {}): TeamRegistrationRequest {
  return {
    id, tournamentId, type: 'team_registration', status: 'pending', teamName: id,
    player1: { name: 'A', email: `${id}-a@example.com` }, player2: { name: 'B' }, requester: { name: 'A', email: `${id}-a@example.com` },
    paymentStatus: 'unpaid', createdAt: now, updatedAt: now, ...overrides,
  };
}
const asRecord = (list: RegistrationRequest[]) => Object.fromEntries(list.map((r) => [r.id, r]));

describe('feePerTeamFor', () => {
  it('uses the category override, else the event default, else the global default', () => {
    expect(feeOf('cat-a')).toBe(300);
    expect(feeOf('cat-b')).toBe(500);
    expect(feeOf('plain')).toBe(300);
    expect(feeOf('missing')).toBe(300);
  });
});

describe('buildPaymentSummary', () => {
  it('counts paid / reported / unpaid and sums SEK per category fee (team = fee, person = half)', () => {
    const summary = buildPaymentSummary({
      pairs: [
        pair('t1', 'cat-a', { paymentStatus: 'paid', paymentConfirmed: true }), // 300 collected
        pair('t2', 'cat-b', { paymentStatus: 'paid' }), // 500 reported
        pair('t3', 'cat-b'), // 500 unpaid
      ],
      requests: asRecord([
        solo('s1', 'cat-b', { paymentStatus: 'paid', paymentConfirmed: true }), // 250 collected
        solo('s2', 'cat-a'), // 150 unpaid
        team('r1', 'cat-a'), // 300 unpaid
      ]),
      tournamentIds: new Set(['cat-a', 'cat-b']),
      feePerTeamOf: feeOf,
    });
    expect(summary).toMatchObject({ total: 6, paid: 2, reported: 1, unpaid: 3, expected: 2000, collected: 550, reportedAmount: 500 });
  });

  it('skips withdrawn teams, paired or rejected solos, team-up requests and other categories', () => {
    const interest: PartnerInterestRequest = {
      id: 'i1', tournamentId: 'cat-a', type: 'partner_interest', status: 'pending', teamName: 'I', targetSoloId: 's-ok',
      requester: { name: 'I', email: 'i@example.com' }, paymentStatus: 'unpaid', createdAt: now, updatedAt: now,
    };
    const summary = buildPaymentSummary({
      pairs: [pair('gone', 'cat-a', { withdrawnAt: now }), pair('off', 'cat-a', { isActive: false }), pair('other', 'plain')],
      requests: asRecord([
        solo('s-ok', 'cat-a'),
        solo('s-paired', 'cat-a', { pairedPairId: 'x' }),
        solo('s-rejected', 'cat-a', { status: 'rejected' }),
        team('r-approved', 'cat-a', { status: 'approved' }),
        interest,
      ]),
      tournamentIds: new Set(['cat-a']),
      feePerTeamOf: feeOf,
    });
    expect(summary.total).toBe(1);
    expect(summary.expected).toBe(150);
  });

  it('does not count a team request twice once it has become a team', () => {
    const summary = buildPaymentSummary({
      pairs: [pair('r1', 'cat-a')], requests: asRecord([team('r1', 'cat-a')]),
      tournamentIds: new Set(['cat-a']), feePerTeamOf: feeOf,
    });
    expect(summary.total).toBe(1);
  });

  it('a solo moved by an organizer is counted in its new category fee', () => {
    const summary = buildPaymentSummary({
      pairs: [], requests: asRecord([solo('moved', 'cat-a', { categoryId: 'cat-b' })]),
      tournamentIds: new Set(['cat-b']), feePerTeamOf: feeOf,
    });
    expect(summary.expected).toBe(250);
  });

  it('builds deduplicated reminder lists for unpaid people only', () => {
    const summary = buildPaymentSummary({
      pairs: [
        pair('t1', 'cat-a', { paymentStatus: 'paid', paymentConfirmed: true }),
        pair('t2', 'cat-a', { player1: { id: 'a', name: 'A', phone: '070 123 45 67', email: 'Dup@Example.com' }, player2: { id: 'b', name: 'B' } }),
      ],
      requests: asRecord([
        solo('s1', 'cat-a', { player1: { name: 'S', phone: '+46701234567', email: 'dup@example.com' }, requester: { name: 'S', phone: '+46701234567', email: 'dup@example.com' } }),
        solo('s2', 'cat-a', { paymentStatus: 'paid' }), // reported: not chased
      ]),
      tournamentIds: new Set(['cat-a']), feePerTeamOf: feeOf,
    });
    expect(summary.unpaidPhones).toEqual(['+46701234567']);
    expect(summary.unpaidEmails).toEqual(['dup@example.com']);
  });
});

describe('requestPaymentStateOf', () => {
  it('needs an organizer confirmation for Paid; a bare "paid" answer is Reported', () => {
    expect(requestPaymentStateOf(solo('a', 'cat-a'))).toBe('unpaid');
    expect(requestPaymentStateOf(solo('a', 'cat-a', { paymentStatus: 'paid' }))).toBe('reported_paid');
    expect(requestPaymentStateOf(solo('a', 'cat-a', { paymentStatus: 'paid', paymentConfirmed: true }))).toBe('paid');
    // A stale confirmation on an unpaid request never counts.
    expect(requestPaymentStateOf(solo('a', 'cat-a', { paymentStatus: 'unpaid', paymentConfirmed: true }))).toBe('unpaid');
  });
});
