import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePairStore } from '../pairStore';
import { useTournamentStore } from '../tournamentStore';
import type { Tournament } from '../../types';
import { useRegistrationRequestStore } from '../registrationRequestStore';
import { publicRegistrationRequestSummary, type TeamRegistrationRequest } from '../../types/registrationRequest';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn(),
  off: vi.fn(),
  uuid: vi.fn(),
}));

vi.mock('../../lib/firebase', () => ({
  getFirebaseDatabase: vi.fn(() => mocks.db),
}));

vi.mock('firebase/database', () => ({
  ref: mocks.ref,
  set: mocks.set,
  update: mocks.update,
  onValue: mocks.onValue,
  off: mocks.off,
}));

vi.mock('uuid', () => ({
  v4: mocks.uuid,
}));

describe('registrationRequestStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.uuid.mockReturnValue('request-1');
    mocks.set.mockResolvedValue(undefined);
    mocks.update.mockResolvedValue(undefined);
    useRegistrationRequestStore.setState({ requests: {} });
    usePairStore.setState({ pairs: {} });
  });

  const validInput = {
    tournamentId: 'tournament-1',
    player1: { name: ' Alice  Andersson ', whatsapp: '070-123 45 67', email: '  Alice@Example.COM ' },
    player2: { name: 'Bob', whatsapp: '+46 72 987 65 43', email: 'Bob@Example.com' },
    paymentStatus: 'unpaid' as const,
  };

  it('submits team registration requests without writing to pairs and saves both partners\' contacts normalised', async () => {
    const result = await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(validInput);

    expect(result).toEqual({ ok: true, id: 'request-1' });
    expect(mocks.ref).toHaveBeenCalledWith(mocks.db, 'registrationRequests/tournament-1/request-1');
    expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      id: 'request-1',
      tournamentId: 'tournament-1',
      type: 'team_registration',
      status: 'pending',
      teamName: 'Alice Andersson / Bob',
      player1: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice@example.com' },
      player2: { name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
      // The registrant is Player 1.
      requester: { name: 'Alice Andersson', email: 'alice@example.com', phone: '+46701234567' },
      paymentStatus: 'unpaid',
    }));
    expect(usePairStore.getState().pairs).toEqual({});
  });

  describe('team registration validation', () => {
    const submit = (overrides: Record<string, unknown>) =>
      useRegistrationRequestStore.getState().submitTeamRegistrationRequest({ ...validInput, ...overrides } as typeof validInput);
    const p1 = (patch: Record<string, string>) => ({ player1: { ...validInput.player1, ...patch } });
    const p2 = (patch: Record<string, string>) => ({ player2: { ...validInput.player2, ...patch } });

    it.each([
      ['missing player 1 name', p1({ name: ' ' }), 'Player 1 name is required'],
      ['missing player 2 name', p2({ name: '' }), 'Player 2 name is required'],
      ['same player twice', p2({ name: 'alice   andersson' }), 'Player 2 must be a different player'],
      ['missing player 1 WhatsApp', p1({ whatsapp: '' }), 'Player 1: WhatsApp number is required'],
      ['missing player 2 WhatsApp', p2({ whatsapp: '' }), 'Player 2: WhatsApp number is required'],
      ['player 1 landline', p1({ whatsapp: '08 123 456 78' }), 'Player 1: That looks like a landline. WhatsApp needs a mobile number (07X…), or use + and the country code for another country'],
      ['player 2 bad email', p2({ email: 'not-an-email' }), 'Player 2: Enter a valid email address, e.g. name@example.com'],
      ['missing player 1 email', p1({ email: '' }), 'Player 1: Email is required'],
      ['missing player 2 email', p2({ email: '' }), 'Player 2: Email is required'],
      ['partners sharing a number', p2({ whatsapp: '0701234567' }), 'Player 2: Use a different WhatsApp number than Player 1'],
      ['partners sharing an email', p2({ email: 'ALICE@example.com' }), 'Player 2: Use a different email address than Player 1'],
      ['missing payment answer', { paymentStatus: undefined }, 'Please tell us whether you have paid the registration fee'],
      ['missing category', { tournamentId: ' ' }, 'Please choose a category'],
    ])('rejects %s without writing', async (_name, overrides, error) => {
      expect(await submit(overrides)).toEqual({ ok: false, error });
      expect(mocks.set).not.toHaveBeenCalled();
    });

    it('rejects the parent event of a category-style tournament (a category must be chosen)', async () => {
      useTournamentStore.setState({
        tournaments: {
          root: { id: 'root', name: 'Cup', tournyStyleEnabled: true, childTournamentIds: ['c1'], status: 'registration' } as Tournament,
        },
      });
      expect(await submit({ tournamentId: 'root' })).toEqual({ ok: false, error: 'Please choose a category' });
      expect(mocks.set).not.toHaveBeenCalled();
      useTournamentStore.setState({ tournaments: {} });
    });

    it('rejects any of the four contacts already pending in the same category, but allows another category', async () => {
      expect((await submit({})).ok).toBe(true);
      mocks.uuid.mockReturnValue('request-2');
      const fresh = (n: number) => ({
        player1: { name: `Carol${n}`, whatsapp: `073 000 00 0${n}`, email: `carol${n}@example.com` },
        player2: { name: `Dave${n}`, whatsapp: `073 111 11 1${n}`, email: `dave${n}@example.com` },
      });

      // Partner 2 of the new team reuses Alice's number / Bob's email: caught on any of the four.
      expect(await submit({ ...fresh(1), player2: { ...fresh(1).player2, whatsapp: '+46 70 123 45 67' } }))
        .toEqual({ ok: false, error: 'This WhatsApp number is already registered in this category.' });
      expect(await submit({ ...fresh(2), player2: { ...fresh(2).player2, whatsapp: '072 987 65 43' } }))
        .toEqual({ ok: false, error: 'This WhatsApp number is already registered in this category.' });
      expect(await submit({ ...fresh(3), player1: { ...fresh(3).player1, email: 'bob@example.com' } }))
        .toEqual({ ok: false, error: 'This email address is already registered in this category.' });
      expect(await submit({ ...fresh(4), player2: { ...fresh(4).player2, email: 'ALICE@example.com' } }))
        .toEqual({ ok: false, error: 'This email address is already registered in this category.' });
      expect(mocks.set).toHaveBeenCalledTimes(1);

      // The same two people may enter a second category.
      const otherCategory = await submit({ tournamentId: 'tournament-2' });
      expect(otherCategory.ok).toBe(true);
    });

    it('checks teams already in the category (organizer clients) for shared contacts', async () => {
      usePairStore.setState({
        pairs: {
          existing: {
            id: 'existing', teamName: 'Old Team', tournamentId: 'tournament-1', isActive: true, createdAt: '',
            player1: { id: 'a', name: 'Zed', phone: '+46729876543' }, player2: { id: 'b', name: 'Yan' },
          },
        },
      });
      expect(await submit({ ...p1({ name: 'Carol', whatsapp: '073 000 00 01', email: 'c@example.com' }) }))
        .toEqual({ ok: false, error: 'This WhatsApp number is already registered in this category.' });
    });

    it('ignores rejected requests when checking duplicates', async () => {
      useRegistrationRequestStore.setState({
        requests: {
          old: {
            id: 'old', tournamentId: 'tournament-1', type: 'team_registration', status: 'rejected', teamName: 'A / B',
            player1: { name: 'A' }, player2: { name: 'B' },
            requester: { name: 'A', email: 'alice@example.com', phone: '+46701234567' },
            createdAt: '', updatedAt: '',
          },
        },
      });
      expect((await submit({})).ok).toBe(true);
    });

    it('retries with the payment answer in the note when old rules reject paymentStatus', async () => {
      mocks.set.mockRejectedValueOnce(Object.assign(new Error('PERMISSION_DENIED: Permission denied'), { code: 'PERMISSION_DENIED' }));
      const result = await submit({ paymentStatus: 'paid' });

      expect(result).toEqual({ ok: true, id: 'request-1' });
      expect(mocks.set).toHaveBeenCalledTimes(2);
      const retried = mocks.set.mock.calls[1][1] as Record<string, unknown>;
      expect(retried.paymentStatus).toBeUndefined();
      expect(retried.note).toBe('Payment reported: paid');
      // Per-player contacts survive the legacy retry.
      expect((retried.player2 as { phone: string }).phone).toBe('+46729876543');
      expect(useRegistrationRequestStore.getState().requests['request-1'].type).toBe('team_registration');
    });

    it('does not retry on non-permission failures', async () => {
      mocks.set.mockRejectedValueOnce(new Error('network down'));
      const result = await submit({});
      expect(result.ok).toBe(false);
      expect(mocks.set).toHaveBeenCalledTimes(1);
    });
  });

  it('submits check-in requests without marking the pair checked in', async () => {
    usePairStore.setState({
      pairs: {
        'pair-1': {
          id: 'pair-1',
          teamName: 'Net Ninjas',
          player1: { id: 'p1', name: '' },
          player2: { id: 'p2', name: '' },
          tournamentId: 'tournament-1',
          isActive: true,
          checkedIn: false,
          createdAt: '2026-05-01T10:00:00.000Z',
        },
      },
    });

    const result = await useRegistrationRequestStore.getState().submitCheckInRequest({
      tournamentId: 'tournament-1',
      pairId: 'pair-1',
      teamName: 'Net Ninjas',
      requester: { name: 'Alice', phone: '+46700000001' },
    });

    expect(result).toEqual({ ok: true, id: 'request-1' });
    expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      type: 'check_in',
      pairId: 'pair-1',
      status: 'pending',
    }));
    expect(usePairStore.getState().pairs['pair-1'].checkedIn).toBe(false);
  });

  it('strips requester and player contact details from public request summaries', () => {
    const request: TeamRegistrationRequest = {
      id: 'request-1',
      tournamentId: 'tournament-1',
      type: 'team_registration',
      status: 'pending',
      teamName: 'Net Ninjas',
      player1: { name: 'Alice Private', phone: '+46700000001', email: 'alice@example.com' },
      player2: { name: 'Bob Private', phone: '+46700000002', email: 'bob@example.com' },
      requester: { name: 'Alice', phone: '+46700000001', email: 'alice@example.com' },
      paymentStatus: 'paid',
      paymentConfirmed: true,
      createdAt: '2026-05-01T10:00:00.000Z',
      updatedAt: '2026-05-01T10:00:00.000Z',
    };

    const serialized = JSON.stringify(publicRegistrationRequestSummary(request));

    expect(serialized).toContain('Net Ninjas');
    expect(serialized).not.toContain('+46700000001');
    expect(serialized).not.toContain('alice@example.com');
    expect(serialized).not.toContain('Alice Private');
    expect(serialized).not.toContain('Bob Private');
    expect(serialized).not.toContain('paymentStatus');
    expect(serialized).not.toContain('paymentConfirmed');
    expect(serialized).not.toContain('paid');
  });
});

describe('registrationRequestStore registration window enforcement', () => {
  const input = {
    tournamentId: 'cat-1',
    player1: { name: 'Alice', whatsapp: '0701234567', email: 'alice@example.com' },
    player2: { name: 'Bob', whatsapp: '0729876543', email: 'bob@example.com' },
    paymentStatus: 'unpaid' as const,
  };

  function tournament(overrides: Partial<Tournament>): Tournament {
    return {
      id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
      settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
      createdAt: '', updatedAt: '', ...overrides,
    } as Tournament;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-29T08:00:00.000Z'));
    mocks.uuid.mockReturnValue('request-1');
    mocks.set.mockResolvedValue(undefined);
    useRegistrationRequestStore.setState({ requests: {} });
  });

  afterEach(() => {
    vi.useRealTimers();
    useTournamentStore.setState({ tournaments: {} });
  });

  function setTournaments(parent: Partial<Tournament>, child: Partial<Tournament> = {}) {
    useTournamentStore.setState({
      tournaments: {
        'root-1': tournament({ id: 'root-1', ...parent }),
        'cat-1': tournament({ id: 'cat-1', parentTournamentId: 'root-1', status: 'setup', ...child }),
      },
    });
  }

  it('accepts submissions before the deadline (deadline inherited from parent)', async () => {
    setTournaments({ registrationDeadlineAt: '2026-03-29T10:00:00.000Z' });
    const result = await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input);
    expect(result.ok).toBe(true);
    expect(mocks.set).toHaveBeenCalledTimes(1);
  });

  it('rejects submissions at and after the deadline without writing', async () => {
    setTournaments({ registrationDeadlineAt: '2026-03-29T08:00:00.000Z' });
    const result = await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input);
    expect(result).toEqual({ ok: false, error: 'Registration has closed.' });
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('rejects submissions before the opening time', async () => {
    setTournaments({ registrationOpensAt: '2026-03-30T08:00:00.000Z' });
    const result = await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input);
    expect(result.ok).toBe(false);
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('rejects when the category is past registration even without a deadline', async () => {
    setTournaments({}, { status: 'group_stage' });
    const result = await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input);
    expect(result).toEqual({ ok: false, error: 'Registration is no longer open for this tournament.' });
    expect(mocks.set).not.toHaveBeenCalled();
  });

  it('keeps current behaviour with no deadline while in setup', async () => {
    setTournaments({});
    const result = await useRegistrationRequestStore.getState().submitTeamRegistrationRequest(input);
    expect(result.ok).toBe(true);
  });
});

describe('registrationRequestStore per-tournament subscription state', () => {
  it('replaces only the requests of the subscribed tournament', () => {
    const base = { type: 'check_in' as const, status: 'pending' as const, pairId: 'p', teamName: 'T', requester: { name: 'A', email: 'a@b.c' }, createdAt: '', updatedAt: '' };
    useRegistrationRequestStore.setState({
      requests: {
        a: { ...base, id: 'a', tournamentId: 'cat-1' },
        b: { ...base, id: 'b', tournamentId: 'cat-2' },
      },
    });
    useRegistrationRequestStore.getState().setRequestsForTournament('cat-1', {});
    expect(Object.keys(useRegistrationRequestStore.getState().requests)).toEqual(['b']);
  });
});

