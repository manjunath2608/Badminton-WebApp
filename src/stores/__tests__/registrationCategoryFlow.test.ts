import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePairStore } from '../pairStore';
import { useTournamentStore } from '../tournamentStore';
import { useRegistrationRequestStore } from '../registrationRequestStore';
import { acceptTeamRequest, checkTeamPlacement, runAutoAccept, releaseRequest } from '../../utils/registrationAutoAccept';
import { getOpenRegistrationCategories, tournamentCategoryLabel } from '../../utils/registrationCategories';
import { canMovePair, movePairPatch } from '../../utils/pairMove';
import { buildPublicTournamentSnapshot } from '../../utils/publicTournamentSnapshot';
import type { Tournament } from '../../types';
import type { TeamRegistrationRequest } from '../../types/registrationRequest';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn(),
  uuid: vi.fn(),
}));

vi.mock('../../lib/firebase', () => ({ getFirebaseDatabase: vi.fn(() => mocks.db) }));
vi.mock('firebase/database', () => ({ ref: mocks.ref, set: mocks.set, update: mocks.update, onValue: mocks.onValue }));
vi.mock('uuid', () => ({ v4: mocks.uuid }));

function t(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

const MD = "Men's Doubles - Intermediate";
const XD = 'Mixed Doubles - Beginner';

function seedEvent(rootOverrides: Partial<Tournament> = {}) {
  useTournamentStore.setState({
    tournaments: {
      root: t({
        id: 'root', name: 'Spring Cup', tournyStyleEnabled: true, childTournamentIds: ['md', 'xd'],
        tournyStyleCategories: [{ id: 'c-md', name: MD, isActive: true }, { id: 'c-xd', name: XD, isActive: true }],
        ...rootOverrides,
      }),
      md: t({ id: 'md', parentTournamentId: 'root', categoryId: 'c-md', categoryLabel: MD }),
      xd: t({ id: 'xd', parentTournamentId: 'root', categoryId: 'c-xd', categoryLabel: XD }),
    },
  });
}

const input = (category: string, n = 1) => ({
  tournamentId: category,
  player1: { name: `Alice${n}`, whatsapp: `070 123 45 6${n}`, email: `alice${n}@example.com` },
  player2: { name: `Bob${n}`, whatsapp: `072 987 65 4${n}`, email: `bob${n}@example.com` },
  paymentStatus: 'paid' as const,
});

function autoDeps() {
  return {
    getPairs: () => usePairStore.getState().pairs,
    addPair: (data: Parameters<ReturnType<typeof usePairStore.getState>['addPair']>[0]) => usePairStore.getState().addPair(data),
    approveRequest: (tid: string, rid: string, by: string) => useRegistrationRequestStore.getState().approveRegistrationRequest(tid, rid, by),
    getTournaments: () => useTournamentStore.getState().tournaments,
    getRequests: () => useRegistrationRequestStore.getState().requests,
    notify: vi.fn(),
  };
}

describe('registration category flow (store + auto-accept, end to end)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.set.mockResolvedValue(undefined);
    mocks.update.mockResolvedValue(undefined);
    let n = 0;
    mocks.uuid.mockImplementation(() => `req-${++n}`);
    usePairStore.setState({ pairs: {} });
    useRegistrationRequestStore.setState({ requests: {} });
    seedEvent();
  });
  afterEach(() => {
    ['req-1', 'req-2', 'req-3'].forEach(releaseRequest);
    useTournamentStore.setState({ tournaments: {} });
    usePairStore.setState({ pairs: {} });
  });

  it('offers exactly the setup categories and files the request + team under the chosen one', async () => {
    const root = useTournamentStore.getState().tournaments.root;
    const offered = getOpenRegistrationCategories(root, useTournamentStore.getState().tournaments, Date.now());
    expect(offered.map(tournamentCategoryLabel)).toEqual([MD, XD].sort());

    const result = await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input('xd'));
    expect(result).toEqual({ ok: true, id: 'req-1' });
    expect(mocks.ref).toHaveBeenCalledWith(mocks.db, 'registrationRequests/xd/req-1');

    const run = await runAutoAccept(new Set(['root', 'md', 'xd']), 'auto:me', autoDeps(), new Set());
    expect(run.accepted).toEqual(['req-1']);

    // The team shows up in the Mixed Doubles category of the main event, nowhere else.
    expect(usePairStore.getState().getPairsByTournament('xd').map((pair) => pair.id)).toEqual(['req-1']);
    expect(usePairStore.getState().getPairsByTournament('md')).toEqual([]);
    const pair = usePairStore.getState().pairs['req-1'];
    expect(pair.requestedCategoryId).toBeUndefined();
    // Both partners' contacts, normalised, flow to the team.
    expect(pair.player1).toMatchObject({ name: 'Alice1', phone: '+46701234561', email: 'alice1@example.com' });
    expect(pair.player2).toMatchObject({ name: 'Bob1', phone: '+46729876541', email: 'bob1@example.com' });
    expect(pair.paymentStatus).toBe('paid');
    // The request is resolved at its own category path.
    expect(mocks.update).toHaveBeenCalledWith({ path: 'registrationRequests/xd/req-1' }, expect.objectContaining({ status: 'approved' }));
  });

  it('lets the admin approve into a different category and records the original choice', async () => {
    seedEvent({ autoAcceptRegistrations: false });
    await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input('xd'));
    // Review mode: auto-accept leaves it pending.
    await runAutoAccept(new Set(['root', 'md', 'xd']), 'auto:me', autoDeps(), new Set());
    expect(usePairStore.getState().pairs).toEqual({});

    const request = useRegistrationRequestStore.getState().requests['req-1'] as TeamRegistrationRequest;
    const result = await acceptTeamRequest(request, 'organizer', autoDeps(), 'md');
    expect(result).toEqual({ ok: true, created: true });

    const pair = usePairStore.getState().pairs['req-1'];
    expect(pair.tournamentId).toBe('md');
    expect(pair.requestedCategoryId).toBe('xd');
    expect(usePairStore.getState().getPairsByTournament('md')).toHaveLength(1);
    // The request stays under the category the registrant used.
    expect(mocks.update).toHaveBeenCalledWith({ path: 'registrationRequests/xd/req-1' }, expect.objectContaining({ status: 'approved', resolvedBy: 'organizer' }));
  });

  it('re-checks duplicates against the target category on approval', async () => {
    seedEvent({ autoAcceptRegistrations: false });
    await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input('xd'));
    const request = useRegistrationRequestStore.getState().requests['req-1'] as TeamRegistrationRequest;

    usePairStore.getState().addPair({
      teamName: 'Someone / Else', tournamentId: 'md',
      player1: { name: 'Zed', email: 'ALICE1@example.com' }, player2: { name: 'Yan' },
    });
    expect(checkTeamPlacement(request, 'md', usePairStore.getState().pairs)).toContain('email address is already registered');
    expect(checkTeamPlacement(request, 'xd', usePairStore.getState().pairs)).toBeNull();

    const blocked = await acceptTeamRequest(request, 'organizer', autoDeps(), 'md');
    expect(blocked).toMatchObject({ ok: false, teamAdded: false });
    expect(Object.keys(usePairStore.getState().pairs)).toHaveLength(1);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('is idempotent even when the team was moved to another category after a failed resolve', async () => {
    await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input('xd'));
    const request = useRegistrationRequestStore.getState().requests['req-1'] as TeamRegistrationRequest;
    mocks.update.mockRejectedValueOnce(new Error('offline'));
    const first = await acceptTeamRequest(request, 'organizer', autoDeps());
    expect(first).toMatchObject({ ok: false, teamAdded: true, created: true });

    const pair = usePairStore.getState().pairs['req-1'];
    const state = useTournamentStore.getState().tournaments;
    expect(canMovePair({ pair, source: state.xd, destination: state.md, groups: {}, matches: {}, pairs: usePairStore.getState().pairs })).toEqual({ ok: true });
    usePairStore.getState().updatePair('req-1', movePairPatch(pair, state.md));

    const retry = await acceptTeamRequest(request, 'organizer', autoDeps());
    expect(retry).toEqual({ ok: true, created: false });
    expect(Object.keys(usePairStore.getState().pairs)).toEqual(['req-1']);
    expect(usePairStore.getState().pairs['req-1']).toMatchObject({ tournamentId: 'md', requestedCategoryId: 'xd' });
  });

  it('keeps contacts and the audit field out of the public snapshot', async () => {
    await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input('xd'));
    const request = useRegistrationRequestStore.getState().requests['req-1'] as TeamRegistrationRequest;
    await acceptTeamRequest(request, 'organizer', autoDeps(), 'md');

    const snapshot = buildPublicTournamentSnapshot(
      'root', useTournamentStore.getState().tournaments, usePairStore.getState().pairs, {}, {}, {}, {}
    );
    const serialized = JSON.stringify(snapshot);
    ['alice1@example.com', 'bob1@example.com', '+46701234561', '+46729876541', 'requestedCategoryId', 'paymentStatus']
      .forEach((secret) => expect(serialized).not.toContain(secret));
    // (The generated team name "Alice1 / Bob1" is public by existing design; player records are blank.)
    expect(snapshot?.pairs['req-1'].player1.name).toBe('');
    expect(snapshot?.pairs['req-1'].tournamentId).toBe('md');
  });
});
