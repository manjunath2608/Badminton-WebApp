import { describe, expect, it, vi } from 'vitest';
import type { Pair, RegistrationRequest, Tournament } from '../../types';
import type { PartnerInterestRequest, SoloRegistrationRequest } from '../../types/registrationRequest';
import {
  buildPairInput,
  checkSoloPlacement,
  combinedPaymentStatus,
  evaluatePairUp,
  pairUpRequests,
  personFromRequest,
  soloPairId,
  unpairedCountsByCategory,
  type PairUpDeps,
} from '../partnerPairing';
import { evaluateAutoAccept, evaluateSoloAutoAccept, runAutoAccept, type AutoAcceptRunDeps } from '../registrationAutoAccept';
import { usePairStore } from '../../stores/pairStore';

function tournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

const tournaments: Record<string, Tournament> = {
  root: tournament({ id: 'root', tournyStyleEnabled: true, childTournamentIds: ['cat-a', 'cat-b'] }),
  'cat-a': tournament({ id: 'cat-a', parentTournamentId: 'root', categoryLabel: 'Open A' }),
  'cat-b': tournament({ id: 'cat-b', parentTournamentId: 'root', categoryLabel: 'Open B' }),
};

let counter = 0;
function solo(name: string, overrides: Partial<SoloRegistrationRequest> = {}): SoloRegistrationRequest {
  counter += 1;
  const phone = `+4670000${String(counter).padStart(4, '0')}`;
  const email = `${name.toLowerCase()}@example.com`;
  return {
    id: `solo-${name.toLowerCase()}`,
    tournamentId: 'cat-a',
    type: 'solo_registration',
    status: 'approved',
    teamName: name,
    player1: { name, phone, email },
    requester: { name, phone, email },
    paymentStatus: 'paid',
    publicConsent: true,
    createdAt: `2026-04-2${counter % 10}T08:00:00.000Z`,
    updatedAt: '2026-04-20T08:00:00.000Z',
    ...overrides,
  };
}

function interest(name: string, targetSoloId: string, overrides: Partial<PartnerInterestRequest> = {}): PartnerInterestRequest {
  counter += 1;
  return {
    id: `interest-${name.toLowerCase()}`,
    tournamentId: 'cat-a',
    type: 'partner_interest',
    status: 'pending',
    teamName: name,
    targetSoloId,
    requester: { name, phone: `+4672000${String(counter).padStart(4, '0')}`, email: `${name.toLowerCase()}@example.com` },
    paymentStatus: 'unpaid',
    createdAt: '2026-04-25T08:00:00.000Z',
    updatedAt: '2026-04-25T08:00:00.000Z',
    ...overrides,
  };
}

function setup(requests: RegistrationRequest[], pairs: Pair[] = []) {
  const state = {
    requests: Object.fromEntries(requests.map((r) => [r.id, r])) as Record<string, RegistrationRequest>,
    pairs: Object.fromEntries(pairs.map((p) => [p.id, p])) as Record<string, Pair>,
  };
  const deps: PairUpDeps = {
    getPairs: () => state.pairs,
    getRequests: () => state.requests,
    getTournaments: () => tournaments,
    addPair: vi.fn((input) => {
      state.pairs[input.id as string] = {
        id: input.id as string, teamName: input.teamName, tournamentId: input.tournamentId, isActive: true,
        createdAt: input.createdAt as string, player1: { id: 'p1', ...input.player1 }, player2: { id: 'p2', ...input.player2 },
        ...(input.paymentStatus ? { paymentStatus: input.paymentStatus } : {}),
        ...(input.pairedFromSolo ? { pairedFromSolo: true } : {}),
      };
      return input.id as string;
    }),
    markPaired: vi.fn(async (_tid, rid, pairId) => {
      state.requests[rid] = { ...state.requests[rid], status: 'approved', pairedPairId: pairId } as RegistrationRequest;
      return { ok: true as const };
    }),
    rejectRequest: vi.fn(async (_tid, rid, _by, reason) => {
      state.requests[rid] = { ...state.requests[rid], status: 'rejected', rejectionReason: reason } as RegistrationRequest;
      return { ok: true as const };
    }),
  };
  return { state, deps };
}

describe('soloPairId and person mapping', () => {
  it('is deterministic and order independent', () => {
    expect(soloPairId('b', 'a')).toBe(soloPairId('a', 'b'));
    expect(soloPairId('a', 'b')).not.toBe(soloPairId('a', 'c'));
    expect(soloPairId('a', 'b')).toMatch(/^[A-Za-z0-9_-]+$/); // safe Firebase key
  });

  it('maps solo and interest requests to the same person shape (moved solo uses the new category)', () => {
    const moved = personFromRequest(solo('Anna', { categoryId: 'cat-b' }));
    expect(moved.categoryId).toBe('cat-b');
    expect(personFromRequest(interest('Bo', 'solo-anna')).name).toBe('Bo');
  });
});

describe('paid arithmetic per person', () => {
  it('team is paid only if both reported paid, and never pre-confirmed', () => {
    expect(combinedPaymentStatus('paid', 'paid')).toBe('paid');
    expect(combinedPaymentStatus('paid', 'unpaid')).toBe('unpaid');
    expect(combinedPaymentStatus('unpaid', 'paid')).toBe('unpaid');
    expect(combinedPaymentStatus(undefined, 'paid')).toBe('unpaid');
    const input = buildPairInput(personFromRequest(solo('Anna')), personFromRequest(solo('Bo', { paymentStatus: 'unpaid' })), 'pid');
    expect(input.paymentStatus).toBe('unpaid');
    expect(input.paymentConfirmed).toBeUndefined();
    expect(input.pairedFromSolo).toBe(true);
    expect(input.teamName).toBe('Anna / Bo');
    expect(input.player1.phone).toBeTruthy();
    expect(input.player2.email).toBe('bo@example.com');
  });
});

describe('confirmed payment carries into the team', () => {
  it('confirms the team only when both people were confirmed by an organizer', () => {
    const confirmed = (name: string) => solo(name, { paymentConfirmed: true });
    const both = buildPairInput(personFromRequest(confirmed('Anna')), personFromRequest(confirmed('Bo')), 'pid');
    expect(both).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
    const oneReported = buildPairInput(personFromRequest(confirmed('Anna')), personFromRequest(solo('Bo')), 'pid');
    expect(oneReported.paymentStatus).toBe('paid');
    expect(oneReported.paymentConfirmed).toBeUndefined();
    const oneUnpaid = buildPairInput(personFromRequest(confirmed('Anna')), personFromRequest(solo('Bo', { paymentStatus: 'unpaid' })), 'pid');
    expect(oneUnpaid.paymentStatus).toBe('unpaid');
    expect(oneUnpaid.paymentConfirmed).toBeUndefined();
  });
});

describe('evaluatePairUp', () => {
  const ctx = (pairs: Pair[] = []) => ({ tournaments, pairs: Object.fromEntries(pairs.map((p) => [p.id, p])) });

  it('allows two waiting players of the same category', () => {
    expect(evaluatePairUp(solo('Anna'), solo('Bo'), ctx())).toEqual({ ok: true });
  });

  it('blocks players from different categories', () => {
    const result = evaluatePairUp(solo('Anna'), solo('Bo', { tournamentId: 'cat-b' }), ctx());
    expect(result).toEqual({ ok: false, error: expect.stringContaining('different categories') });
  });

  it('treats a moved player as belonging to the new category', () => {
    expect(evaluatePairUp(solo('Anna'), solo('Bo', { tournamentId: 'cat-b', categoryId: 'cat-a' }), ctx()).ok).toBe(true);
  });

  it('blocks a withdrawn (rejected) or already paired player (stale screen)', () => {
    expect(evaluatePairUp(solo('Anna'), solo('Bo', { status: 'rejected' }), ctx())).toEqual({ ok: false, error: expect.stringContaining('removed') });
    expect(evaluatePairUp(solo('Anna'), solo('Bo', { pairedPairId: 'x' }), ctx())).toEqual({ ok: false, error: expect.stringContaining('already in a team') });
    expect(evaluatePairUp(solo('Anna'), undefined, ctx())).toEqual({ ok: false, error: 'This request no longer exists' });
  });

  it('blocks the same person twice, shared contacts and people already in a team', () => {
    const anna = solo('Anna');
    expect(evaluatePairUp(anna, anna, ctx()).ok).toBe(false);
    const clone = solo('Anna2', { player1: { ...anna.player1, name: 'Another' }, requester: anna.requester });
    expect(evaluatePairUp(anna, clone, ctx())).toEqual({ ok: false, error: expect.stringContaining('same person') });
    const team: Pair = {
      id: 'pr', teamName: 'Carl / Dina', tournamentId: 'cat-a', isActive: true, createdAt: '',
      player1: { id: 'a', name: 'Carl' }, player2: { id: 'b', name: 'Bo', phone: '+46701111111' },
    };
    expect(evaluatePairUp(solo('Anna'), solo('Bo'), ctx([team])).ok).toBe(false);
    const sharedPhone = solo('Eva', { player1: { name: 'Eva', phone: '+46701111111', email: 'e@x.se' } });
    expect(evaluatePairUp(solo('Anna'), sharedPhone, ctx([team])).ok).toBe(false);
  });

  it('does not look at the registration window: organizers can pair after it closed', () => {
    const closed = { ...tournaments, root: { ...tournaments.root, registrationDeadlineAt: '2020-01-01T00:00:00.000Z' }, 'cat-a': { ...tournaments['cat-a'], status: 'group_stage' as const } };
    expect(evaluatePairUp(solo('Anna'), solo('Bo'), { tournaments: closed, pairs: {} }).ok).toBe(true);
  });
});

describe('pairUpRequests', () => {
  it('creates one team with both contacts, marks both solo requests paired, and is idempotent on retry', async () => {
    const anna = solo('Anna');
    const bo = solo('Bo', { paymentStatus: 'unpaid' });
    const { state, deps } = setup([anna, bo]);
    const first = await pairUpRequests(anna.id, bo.id, 'org', deps);
    expect(first).toMatchObject({ ok: true, created: true, teamName: 'Anna / Bo' });
    const pairId = soloPairId(anna.id, bo.id);
    expect(state.pairs[pairId]).toMatchObject({ pairedFromSolo: true, paymentStatus: 'unpaid', tournamentId: 'cat-a' });
    expect(state.pairs[pairId].player1.phone).toBe(anna.player1.phone);
    expect(state.pairs[pairId].player2.email).toBe('bo@example.com');
    expect(state.requests[anna.id]).toMatchObject({ status: 'approved', pairedPairId: pairId });
    expect(state.requests[bo.id]).toMatchObject({ status: 'approved', pairedPairId: pairId });

    // Retry, in either order: nothing new is created.
    const again = await pairUpRequests(bo.id, anna.id, 'org', deps);
    expect(again).toMatchObject({ ok: true, created: false });
    expect(deps.addPair).toHaveBeenCalledTimes(1);
    expect(Object.keys(state.pairs)).toHaveLength(1);
  });

  it('finishes resolving after a failed "mark paired" without adding the team twice', async () => {
    const anna = solo('Anna');
    const bo = solo('Bo');
    const { state, deps } = setup([anna, bo]);
    (deps.markPaired as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ok: false, error: 'offline' });
    const failed = await pairUpRequests(anna.id, bo.id, 'org', deps);
    expect(failed).toMatchObject({ ok: false, teamAdded: true });
    const retried = await pairUpRequests(anna.id, bo.id, 'org', deps);
    expect(retried).toMatchObject({ ok: true, created: false });
    expect(Object.keys(state.pairs)).toHaveLength(1);
    expect(state.requests[bo.id]).toMatchObject({ pairedPairId: soloPairId(anna.id, bo.id) });
  });

  it('guards against a double click (second call while the first is running)', async () => {
    const anna = solo('Anna');
    const bo = solo('Bo');
    const { state, deps } = setup([anna, bo]);
    const [a, b] = await Promise.all([
      pairUpRequests(anna.id, bo.id, 'org', deps),
      pairUpRequests(anna.id, bo.id, 'org', deps),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(Object.keys(state.pairs)).toHaveLength(1);
  });

  it('aborts when one player withdrew meanwhile (stale state read at click time)', async () => {
    const anna = solo('Anna');
    const bo = solo('Bo');
    const { state, deps } = setup([anna, bo]);
    state.requests[bo.id] = { ...bo, status: 'rejected' };
    const result = await pairUpRequests(anna.id, bo.id, 'org', deps);
    expect(result).toMatchObject({ ok: false, teamAdded: false });
    expect(Object.keys(state.pairs)).toHaveLength(0);
  });

  it('blocks pairing across categories', async () => {
    const anna = solo('Anna');
    const bo = solo('Bo', { tournamentId: 'cat-b' });
    const { state, deps } = setup([anna, bo]);
    expect((await pairUpRequests(anna.id, bo.id, 'org', deps)).ok).toBe(false);
    expect(Object.keys(state.pairs)).toHaveLength(0);
  });

  it('approves a partner_interest: pairs the target with the requester, resolves both and closes other asks', async () => {
    const anna = solo('Anna');
    const ask = interest('Cleo', anna.id, { paymentStatus: 'paid' });
    const other = interest('Dan', anna.id);
    const { state, deps } = setup([anna, ask, other]);
    const result = await pairUpRequests(anna.id, ask.id, 'org', deps);
    expect(result).toMatchObject({ ok: true, teamName: 'Anna / Cleo' });
    expect(state.pairs[soloPairId(anna.id, ask.id)].paymentStatus).toBe('paid'); // both reported paid
    expect(state.requests[ask.id]).toMatchObject({ status: 'approved', pairedPairId: soloPairId(anna.id, ask.id) });
    expect(state.requests[anna.id]).toMatchObject({ status: 'approved', pairedPairId: soloPairId(anna.id, ask.id) });
    expect(state.requests[other.id]).toMatchObject({ status: 'rejected' });
  });

  it('refuses an interest request whose target was paired elsewhere', async () => {
    const anna = solo('Anna', { pairedPairId: 'solo-x_y' });
    const ask = interest('Cleo', anna.id);
    const { deps } = setup([anna, ask]);
    expect(await pairUpRequests(anna.id, ask.id, 'org', deps)).toMatchObject({ ok: false });
  });

  it('works end to end with the real pair store (deterministic id, phone/email carried)', async () => {
    usePairStore.setState({ pairs: {} });
    const anna = solo('Anna');
    const bo = solo('Bo');
    const { state, deps } = setup([anna, bo]);
    deps.getPairs = () => usePairStore.getState().pairs;
    deps.addPair = (input) => usePairStore.getState().addPair(input);
    await pairUpRequests(anna.id, bo.id, 'org', deps);
    const pair = usePairStore.getState().pairs[soloPairId(anna.id, bo.id)];
    expect(pair).toMatchObject({ teamName: 'Anna / Bo', pairedFromSolo: true, isActive: true, tournamentId: 'cat-a' });
    expect(pair.player2.phone).toBe(bo.player1.phone);
    expect(state.requests[bo.id].status).toBe('approved');
    usePairStore.setState({ pairs: {} });
  });
});

describe('category change and counters', () => {
  it('blocks a move into a category where the person is already in a team or listed', () => {
    const anna = solo('Anna');
    const team: Pair = {
      id: 'pr', teamName: 'Anna / Zed', tournamentId: 'cat-b', isActive: true, createdAt: '',
      player1: { id: 'a', name: 'Anna' }, player2: { id: 'b', name: 'Zed' },
    };
    const requests = { [anna.id]: anna };
    expect(checkSoloPlacement(anna, 'cat-b', { tournaments, pairs: { pr: team }, requests })).toContain('already in a team');
    expect(checkSoloPlacement(anna, 'cat-b', { tournaments, pairs: {}, requests })).toBeNull();
    expect(checkSoloPlacement(anna, 'missing', { tournaments, pairs: {}, requests })).toContain('no longer exists');
    const listed = solo('Anna Twin', { tournamentId: 'cat-b', player1: { ...anna.player1, name: 'Anna Twin' }, requester: anna.requester });
    expect(checkSoloPlacement(anna, 'cat-b', { tournaments, pairs: {}, requests: { ...requests, [listed.id]: listed } })).toContain('already listed');
  });

  it('counts unpaired players per effective category (pending and waiting, not paired or removed)', () => {
    const requests = Object.fromEntries([
      solo('A1'), solo('A2', { status: 'pending' }), solo('A3', { pairedPairId: 'x' }), solo('A4', { status: 'rejected' }),
      solo('B1', { tournamentId: 'cat-a', categoryId: 'cat-b' }),
    ].map((r) => [r.id, r]));
    const counts = unpairedCountsByCategory(requests);
    expect(counts.get('cat-a')).toBe(2);
    expect(counts.get('cat-b')).toBe(1);
  });
});

describe('auto-accept never pairs solo players', () => {
  const baseDeps = (requests: RegistrationRequest[], pairs: Pair[] = []) => {
    const state = {
      requests: Object.fromEntries(requests.map((r) => [r.id, r])) as Record<string, RegistrationRequest>,
      pairs: Object.fromEntries(pairs.map((p) => [p.id, p])) as Record<string, Pair>,
    };
    const addPair = vi.fn();
    const approveRequest = vi.fn(async (_t: string, id: string) => {
      state.requests[id] = { ...state.requests[id], status: 'approved' } as RegistrationRequest;
      return { ok: true as const };
    });
    const notify = vi.fn();
    const deps: AutoAcceptRunDeps = {
      getPairs: () => state.pairs, addPair, approveRequest,
      getTournaments: () => tournaments, getRequests: () => state.requests, notify,
    };
    return { state, deps, addPair, approveRequest, notify };
  };

  it('lists a pending solo player (status approved) without creating a pair', async () => {
    const anna = solo('Anna', { status: 'pending', createdAt: new Date().toISOString() });
    const { deps, addPair, approveRequest, notify } = baseDeps([anna]);
    const result = await runAutoAccept(new Set(['cat-a', 'cat-b', 'root']), 'auto:x', deps, new Set());
    expect(result.accepted).toEqual([anna.id]);
    expect(addPair).not.toHaveBeenCalled();
    expect(approveRequest).toHaveBeenCalledWith('cat-a', anna.id, 'auto:x');
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('looking for a partner') }));
  });

  it('leaves a solo for manual review when the contact already belongs to a team', async () => {
    const anna = solo('Anna', { status: 'pending', createdAt: new Date().toISOString() });
    const team: Pair = {
      id: 'pr', teamName: 'Zed / Yan', tournamentId: 'cat-a', isActive: true, createdAt: '',
      player1: { id: 'a', name: 'Zed', phone: anna.player1.phone }, player2: { id: 'b', name: 'Yan' },
    };
    const { deps, approveRequest, notify } = baseDeps([anna], [team]);
    await runAutoAccept(new Set(['cat-a']), 'auto:x', deps, new Set());
    expect(approveRequest).not.toHaveBeenCalled();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: 'warning' }));
  });

  it('does not list a solo submitted outside the registration window', () => {
    const late = solo('Anna', { status: 'pending', createdAt: '2026-06-01T00:00:00.000Z' });
    const closed = { ...tournaments, root: { ...tournaments.root, registrationDeadlineAt: '2026-05-01T00:00:00.000Z' } };
    expect(evaluateSoloAutoAccept(late, { tournaments: closed, pairs: {}, requests: {} })).toMatchObject({ action: 'skip', code: 'outside_window' });
  });

  it('sends a team registration by someone already waiting as a solo to manual review', () => {
    const anna = solo('Anna');
    const team: RegistrationRequest = {
      id: 'team-1', tournamentId: 'cat-a', type: 'team_registration', status: 'pending', teamName: 'Anna / Bo',
      player1: { name: 'Anna', phone: anna.player1.phone, email: 'other@example.com' },
      player2: { name: 'Bo', phone: '+46702222222', email: 'bo2@example.com' },
      requester: { name: 'Anna', phone: anna.player1.phone, email: 'other@example.com' },
      createdAt: new Date().toISOString(), updatedAt: '',
    };
    const decision = evaluateAutoAccept(team, { tournaments, pairs: {}, requests: { [anna.id]: anna, [team.id]: team } });
    expect(decision).toMatchObject({ action: 'skip', code: 'duplicate_contact' });
  });
});
