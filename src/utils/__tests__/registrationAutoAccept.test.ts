import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pair, RegistrationRequest, Tournament } from '../../types';
import type { TeamRegistrationRequest } from '../../types/registrationRequest';
import {
  claimRequest,
  evaluateAutoAccept,
  isAutoAcceptEnabled,
  releaseRequest,
  runAutoAccept,
  type AutoAcceptNotice,
  type AutoAcceptRunDeps,
} from '../registrationAutoAccept';
import { usePairStore } from '../../stores/pairStore';
import { buildPublicTournamentSnapshot } from '../publicTournamentSnapshot';
import { countUnpaid, pairPaymentState, requestPaymentStatus } from '../payment';

function tournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

function request(overrides: Partial<TeamRegistrationRequest> = {}): TeamRegistrationRequest {
  return {
    id: 'req-1',
    tournamentId: 'cat-1',
    type: 'team_registration',
    status: 'pending',
    teamName: 'Alice / Bob',
    player1: { name: 'Alice' },
    player2: { name: 'Bob' },
    requester: { name: 'Alice', email: 'alice@example.com', phone: '+46701234567' },
    paymentStatus: 'unpaid',
    createdAt: '2026-03-29T08:00:00.000Z',
    updatedAt: '2026-03-29T08:00:00.000Z',
    ...overrides,
  };
}

function pair(overrides: Partial<Pair> = {}): Pair {
  return {
    id: 'pair-x', teamName: 'Other Team', tournamentId: 'cat-1', isActive: true, createdAt: '2026-03-01T00:00:00.000Z',
    player1: { id: 'a', name: 'Carol' }, player2: { id: 'b', name: 'Dave' }, ...overrides,
  };
}

function setup(opts: {
  root?: Partial<Tournament>;
  category?: Partial<Tournament>;
  requests?: TeamRegistrationRequest[];
  pairs?: Pair[];
  approveOk?: boolean;
} = {}) {
  const state = {
    tournaments: {
      'root-1': tournament({ id: 'root-1', ...opts.root }),
      'cat-1': tournament({ id: 'cat-1', parentTournamentId: 'root-1', categoryLabel: "Men's Doubles", status: 'setup', ...opts.category }),
    } as Record<string, Tournament>,
    pairs: Object.fromEntries((opts.pairs || []).map((p) => [p.id, p])) as Record<string, Pair>,
    requests: Object.fromEntries((opts.requests || [request()]).map((r) => [r.id, r])) as Record<string, RegistrationRequest>,
  };
  const notices: AutoAcceptNotice[] = [];
  const approve = vi.fn(async (tid: string, rid: string, by: string) => {
    if (opts.approveOk === false) return { ok: false as const, error: 'offline' };
    const existing = state.requests[rid];
    if (existing) state.requests[rid] = { ...existing, status: 'approved', resolvedBy: by } as RegistrationRequest;
    void tid;
    return { ok: true as const };
  });
  const deps: AutoAcceptRunDeps = {
    getPairs: () => state.pairs,
    addPair: (input) => {
      const id = input.id || `generated-${Object.keys(state.pairs).length}`;
      if (state.pairs[id]) return id;
      state.pairs[id] = {
        id, teamName: input.teamName, tournamentId: input.tournamentId, isActive: true,
        createdAt: input.createdAt || 'now',
        player1: { id: `${id}-p1`, ...input.player1 }, player2: { id: `${id}-p2`, ...input.player2 },
        ...(input.paymentStatus ? { paymentStatus: input.paymentStatus } : {}),
        ...(input.paymentConfirmed ? { paymentConfirmed: true } : {}),
      };
      return id;
    },
    approveRequest: approve,
    getTournaments: () => state.tournaments,
    getRequests: () => state.requests,
    notify: (notice) => notices.push(notice),
  };
  return { state, deps, notices, approve };
}

const IDS = new Set(['cat-1']);

describe('isAutoAcceptEnabled', () => {
  it('defaults to ON and honours the parent and category values', () => {
    const tournaments = {
      root: tournament({ id: 'root' }),
      off: tournament({ id: 'off', autoAcceptRegistrations: false }),
      child: tournament({ id: 'child', parentTournamentId: 'off' }),
      childOn: tournament({ id: 'childOn', parentTournamentId: 'off', autoAcceptRegistrations: true }),
    };
    expect(isAutoAcceptEnabled(tournaments.root, tournaments)).toBe(true);
    expect(isAutoAcceptEnabled(tournaments.off, tournaments)).toBe(false);
    expect(isAutoAcceptEnabled(tournaments.child, tournaments)).toBe(false);
    expect(isAutoAcceptEnabled(tournaments.childOn, tournaments)).toBe(true);
    expect(isAutoAcceptEnabled(undefined, tournaments)).toBe(false);
  });
});

describe('runAutoAccept', () => {
  beforeEach(() => {
    releaseRequest('req-1');
    releaseRequest('req-2');
  });

  it('creates the pair in the request category, marks it approved and notifies', async () => {
    const { state, deps, notices, approve } = setup();
    const result = await runAutoAccept(IDS, 'auto:me', deps, new Set());

    expect(result.accepted).toEqual(['req-1']);
    const created = Object.values(state.pairs);
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ id: 'req-1', tournamentId: 'cat-1', teamName: 'Alice / Bob', paymentStatus: 'unpaid', createdAt: '2026-03-29T08:00:00.000Z' });
    expect(created[0].player1).toMatchObject({ name: 'Alice', phone: '+46701234567', email: 'alice@example.com' });
    expect(approve).toHaveBeenCalledWith('cat-1', 'req-1', 'auto:me');
    expect(state.requests['req-1'].status).toBe('approved');
    expect(notices).toEqual([{ type: 'success', message: "New team registered: Alice / Bob (Men's Doubles) — Unpaid" }]);
  });

  it('labels a self-reported payment as Reported paid', async () => {
    const { deps, notices } = setup({ requests: [request({ paymentStatus: 'paid' })] });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(notices[0].message).toBe("New team registered: Alice / Bob (Men's Doubles) — Reported paid");
  });

  it('reads the payment answer from the legacy note marker', async () => {
    const legacy = request({ paymentStatus: undefined, note: 'Payment reported: paid' });
    expect(requestPaymentStatus(legacy)).toBe('paid');
    const { state, deps } = setup({ requests: [legacy] });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(state.pairs['req-1'].paymentStatus).toBe('paid');
    expect(state.pairs['req-1'].paymentConfirmed).toBeUndefined();
  });

  it('is idempotent: a second run (or a second device) creates no duplicate', async () => {
    const { state, deps, notices } = setup();
    await runAutoAccept(IDS, 'auto:a', deps, new Set());
    await runAutoAccept(IDS, 'auto:b', deps, new Set());
    expect(Object.keys(state.pairs)).toEqual(['req-1']);
    expect(notices).toHaveLength(1);
  });

  it('finishes resolving after a failed approve without adding a second team', async () => {
    const { state, deps, notices, approve } = setup({ approveOk: false });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(Object.keys(state.pairs)).toEqual(['req-1']);
    expect(state.requests['req-1'].status).toBe('pending');

    approve.mockImplementation(async (_t, rid) => {
      state.requests[rid] = { ...state.requests[rid], status: 'approved' } as RegistrationRequest;
      return { ok: true as const };
    });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(Object.keys(state.pairs)).toEqual(['req-1']);
    expect(state.requests['req-1'].status).toBe('approved');
    // The team was added silently on the retry: no second "new team" toast.
    expect(notices.filter((n) => n.type === 'success')).toHaveLength(1);
  });

  it('two concurrent runs in one tab process a request once (synchronous guard)', async () => {
    const { state, deps, approve } = setup();
    await Promise.all([
      runAutoAccept(IDS, 'auto:me', deps, new Set()),
      runAutoAccept(IDS, 'auto:me', deps, new Set()),
    ]);
    expect(Object.keys(state.pairs)).toEqual(['req-1']);
    expect(approve).toHaveBeenCalledTimes(1);
  });

  it('skips a request already claimed by the manual Approve button', async () => {
    const { state, deps } = setup();
    expect(claimRequest('req-1')).toBe(true);
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(state.pairs).toEqual({});
    releaseRequest('req-1');
  });

  it('does nothing when the setting is OFF', async () => {
    const { state, deps, notices, approve } = setup({ root: { autoAcceptRegistrations: false } });
    const result = await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(state.pairs).toEqual({});
    expect(approve).not.toHaveBeenCalled();
    expect(notices).toEqual([]);
    expect(result.accepted).toEqual([]);
  });

  it('ignores categories outside the given tournament ids and non-pending / check-in requests', async () => {
    const { state, deps } = setup({
      requests: [request({ id: 'req-2', tournamentId: 'cat-other' }), request({ id: 'req-3', status: 'rejected' })],
    });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(state.pairs).toEqual({});
  });

  it('uses the submission time, not now, for the window check', async () => {
    const root = { registrationDeadlineAt: '2026-03-29T10:00:00.000Z' };
    // Deadline long passed "now", but the request arrived before it: accepted.
    const early = setup({ root, requests: [request({ createdAt: '2026-03-29T09:59:00.000Z' })] });
    await runAutoAccept(IDS, 'auto:me', early.deps, new Set());
    expect(Object.keys(early.state.pairs)).toEqual(['req-1']);

    // Arrived after the deadline: stays pending with a reason.
    const late = setup({ root, requests: [request({ createdAt: '2026-03-29T10:00:01.000Z' })] });
    const notified = new Set<string>();
    await runAutoAccept(IDS, 'auto:me', late.deps, notified);
    expect(late.state.pairs).toEqual({});
    expect(late.state.requests['req-1'].status).toBe('pending');
    expect(late.notices[0].type).toBe('warning');
    expect(late.notices[0].message).toContain('outside the registration window');

    // Only reported once per request.
    await runAutoAccept(IDS, 'auto:me', late.deps, notified);
    expect(late.notices).toHaveLength(1);
  });

  it('skips when the category has moved past registration', async () => {
    const { state, deps } = setup({ category: { status: 'group_stage' } });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(state.pairs).toEqual({});
    const decision = evaluateAutoAccept(request(), { tournaments: state.tournaments, pairs: state.pairs, requests: state.requests });
    expect(decision).toMatchObject({ action: 'skip', code: 'category_closed' });
  });

  it('keeps duplicates pending with a visible reason', async () => {
    const sameTeam = setup({ pairs: [pair({ teamName: 'Alice / Bob', player1: { id: 'a', name: 'Zed' }, player2: { id: 'b', name: 'Yan' } })] });
    await runAutoAccept(IDS, 'auto:me', sameTeam.deps, new Set());
    expect(Object.keys(sameTeam.state.pairs)).toEqual(['pair-x']);
    expect(sameTeam.notices[0].message).toContain('already registered with different players');

    const samePlayer = setup({ pairs: [pair({ player1: { id: 'a', name: 'alice' } })] });
    const decision = evaluateAutoAccept(request(), { tournaments: samePlayer.state.tournaments, pairs: samePlayer.state.pairs, requests: samePlayer.state.requests });
    expect(decision).toMatchObject({ action: 'skip', code: 'duplicate_player' });

    const samePhone = setup({ pairs: [pair({ player1: { id: 'a', name: 'Carol', phone: '070 123 45 67' } })] });
    expect(evaluateAutoAccept(request(), { tournaments: samePhone.state.tournaments, pairs: samePhone.state.pairs, requests: samePhone.state.requests }))
      .toMatchObject({ action: 'skip', code: 'duplicate_contact' });

    const sameEmail = setup({ pairs: [pair({ player2: { id: 'b', name: 'Dave', email: 'ALICE@example.com' } })] });
    expect(evaluateAutoAccept(request(), { tournaments: sameEmail.state.tournaments, pairs: sameEmail.state.pairs, requests: sameEmail.state.requests }))
      .toMatchObject({ action: 'skip', code: 'duplicate_contact' });
  });

  it('lets the earlier of two pending requests with the same contact win', async () => {
    const first = request({ id: 'req-1', createdAt: '2026-03-29T08:00:00.000Z' });
    const second = request({
      id: 'req-2', teamName: 'Carol / Dave', player1: { name: 'Carol' }, player2: { name: 'Dave' },
      createdAt: '2026-03-29T08:05:00.000Z',
    });
    const { state, deps } = setup({ requests: [second, first] });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(Object.keys(state.pairs)).toEqual(['req-1']);
    expect(state.requests['req-2'].status).toBe('pending');
  });

  it('does not let a removed team block a later registration with the same contact', async () => {
    const approvedBefore = request({ id: 'old', status: 'approved', createdAt: '2026-03-28T08:00:00.000Z' });
    const retry = request({ id: 'req-1', teamName: 'Alice / Bob', createdAt: '2026-03-29T08:00:00.000Z' });
    const { state, deps } = setup({ requests: [approvedBefore, retry] });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(Object.keys(state.pairs)).toEqual(['req-1']);
  });
});

describe('payment confirmation on a pending request', () => {
  beforeEach(() => releaseRequest('req-1'));

  it('keeps an organizer confirmation when the team request becomes a team', async () => {
    const { state, deps } = setup({ requests: [request({ paymentStatus: 'paid', paymentConfirmed: true })] });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(state.pairs['req-1']).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
    expect(pairPaymentState(state.pairs['req-1'])).toBe('paid');
  });

  it('does not confirm a team whose registrant only reported paying', async () => {
    const { state, deps } = setup({ requests: [request({ paymentStatus: 'paid' })] });
    await runAutoAccept(IDS, 'auto:me', deps, new Set());
    expect(pairPaymentState(state.pairs['req-1'])).toBe('reported_paid');
  });
});

describe('payment helpers and privacy', () => {
  it('derives the organizer payment state', () => {
    expect(pairPaymentState({})).toBe('unpaid');
    expect(pairPaymentState({ paymentStatus: 'unpaid' })).toBe('unpaid');
    expect(pairPaymentState({ paymentStatus: 'paid' })).toBe('reported_paid');
    expect(pairPaymentState({ paymentStatus: 'paid', paymentConfirmed: true })).toBe('paid');
    expect(countUnpaid([pair(), pair({ id: 'b', paymentStatus: 'paid' }), pair({ id: 'c', paymentStatus: 'paid', paymentConfirmed: true })])).toBe(1);
  });

  it('setPairPayment confirms paid and clears confirmation on unpaid', () => {
    usePairStore.setState({ pairs: { p: pair({ id: 'p', paymentStatus: 'paid' }) } });
    usePairStore.getState().setPairPayment('p', 'paid');
    expect(usePairStore.getState().pairs.p).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
    usePairStore.getState().setPairPayment('p', 'unpaid');
    expect(usePairStore.getState().pairs.p).toMatchObject({ paymentStatus: 'unpaid', paymentConfirmed: false });
    usePairStore.setState({ pairs: {} });
  });

  it('addPair with an explicit id is idempotent and never overwrites an existing pair', () => {
    usePairStore.setState({ pairs: {} });
    const input = { id: 'req-9', teamName: 'A / B', player1: { name: 'A' }, player2: { name: 'B' }, tournamentId: 'cat-1', paymentStatus: 'paid' as const };
    usePairStore.getState().addPair(input);
    usePairStore.getState().setPairCheckIn('req-9', true);
    usePairStore.getState().addPair(input);
    expect(Object.keys(usePairStore.getState().pairs)).toEqual(['req-9']);
    expect(usePairStore.getState().pairs['req-9'].checkedIn).toBe(true);
    usePairStore.setState({ pairs: {} });
  });

  it('never exposes payment status or contacts in the public snapshot', () => {
    const tournaments = { t: tournament({ id: 't' }) };
    const snapshot = buildPublicTournamentSnapshot('t', tournaments, {
      p: pair({
        id: 'p', tournamentId: 't', paymentStatus: 'paid', paymentConfirmed: true,
        player1: { id: 'a', name: 'Alice', phone: '+46701234567', email: 'alice@example.com' },
      }),
    }, {}, {}, {}, {});
    const serialized = JSON.stringify(snapshot);
    expect(serialized).not.toContain('payment');
    expect(serialized).not.toContain('+46701234567');
    expect(serialized).not.toContain('alice@example.com');
  });
});
