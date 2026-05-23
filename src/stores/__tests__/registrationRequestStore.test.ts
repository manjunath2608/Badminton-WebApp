import { beforeEach, describe, expect, it, vi } from 'vitest';
import { usePairStore } from '../pairStore';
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

  it('submits team registration requests without writing to pairs', async () => {
    const result = await useRegistrationRequestStore.getState().submitTeamRegistrationRequest({
      tournamentId: 'tournament-1',
      teamName: 'Net Ninjas',
      player1: { name: 'Alice', phone: '+46700000001', email: 'alice@example.com' },
      player2: { name: 'Bob', phone: '+46700000002' },
      requester: { name: 'Alice', email: 'alice@example.com' },
      skillLevel: 'intermediate',
    });

    expect(result).toEqual({ ok: true, id: 'request-1' });
    expect(mocks.ref).toHaveBeenCalledWith(mocks.db, 'registrationRequests/tournament-1/request-1');
    expect(mocks.set).toHaveBeenCalledWith({ path: 'registrationRequests/tournament-1/request-1' }, expect.objectContaining({
      id: 'request-1',
      tournamentId: 'tournament-1',
      type: 'team_registration',
      status: 'pending',
      teamName: 'Net Ninjas',
      player1: { name: 'Alice', phone: '+46700000001', email: 'alice@example.com' },
      player2: { name: 'Bob', phone: '+46700000002' },
      requester: { name: 'Alice', email: 'alice@example.com' },
      skillLevel: 'intermediate',
    }));
    expect(usePairStore.getState().pairs).toEqual({});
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
      createdAt: '2026-05-01T10:00:00.000Z',
      updatedAt: '2026-05-01T10:00:00.000Z',
    };

    const serialized = JSON.stringify(publicRegistrationRequestSummary(request));

    expect(serialized).toContain('Net Ninjas');
    expect(serialized).not.toContain('+46700000001');
    expect(serialized).not.toContain('alice@example.com');
    expect(serialized).not.toContain('Alice Private');
    expect(serialized).not.toContain('Bob Private');
  });
});
