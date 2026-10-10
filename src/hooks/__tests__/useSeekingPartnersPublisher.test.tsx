import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSeekingPartnersPublisher } from '../useSeekingPartnersPublisher';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import type { Tournament } from '../../types';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path?: string) => ({ path })),
  update: vi.fn(),
}));
vi.mock('../../lib/firebase', () => ({ getFirebaseDatabase: vi.fn(() => mocks.db) }));
vi.mock('firebase/database', () => ({ ref: mocks.ref, update: mocks.update }));

function tournament(overrides: Partial<Tournament>): Tournament {
  return {
    id: 'x', name: 'Cup', date: '2026-05-02', venue: 'Hall', numberOfCourts: 1, status: 'registration',
    settings: { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard', pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true },
    createdAt: '', updatedAt: '', ...overrides,
  } as Tournament;
}

const solo = {
  id: 'solo-1', tournamentId: 'cat-a', type: 'solo_registration', status: 'approved', teamName: 'Anna Svensson',
  player1: { name: 'Anna Svensson', phone: '+46701234567', email: 'anna@example.com' },
  requester: { name: 'Anna Svensson', phone: '+46701234567', email: 'anna@example.com' },
  paymentStatus: 'paid', publicConsent: true, publicNote: 'evenings', createdAt: '', updatedAt: '',
} as const;

describe('useSeekingPartnersPublisher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue(undefined);
    useTournamentStore.setState({
      tournaments: {
        root: tournament({ id: 'root', tournyStyleEnabled: true, childTournamentIds: ['cat-a'] }),
        'cat-a': tournament({ id: 'cat-a', parentTournamentId: 'root' }),
      },
    });
    useRegistrationRequestStore.setState({ requests: {}, loadedTournamentIds: {} });
  });
  afterEach(() => {
    cleanup();
    useTournamentStore.setState({ tournaments: {} });
    useRegistrationRequestStore.setState({ requests: {}, loadedTournamentIds: {} });
  });

  it('does not publish before the requests have loaded (would erase a good list)', () => {
    renderHook(() => useSeekingPartnersPublisher('cat-a', true));
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('publishes only the sanitised child, updates when a player is paired, and clears it when empty', () => {
    useRegistrationRequestStore.setState({ requests: { 'solo-1': solo as never }, loadedTournamentIds: { root: true, 'cat-a': true } });
    renderHook(() => useSeekingPartnersPublisher('cat-a', true));
    expect(mocks.update).toHaveBeenCalledTimes(1);
    const updates = mocks.update.mock.calls[0][1] as Record<string, unknown>;
    expect(updates['publicTournaments/root/seekingPartners']).toEqual({
      'solo-1': { id: 'solo-1', categoryId: 'cat-a', firstName: 'Anna', note: 'evenings' },
    });
    expect(JSON.stringify(updates)).not.toMatch(/46701234567|anna@example|Svensson|paid/);

    act(() => {
      useRegistrationRequestStore.setState({ requests: { 'solo-1': { ...solo, pairedPairId: 'p' } as never } });
    });
    expect(mocks.update).toHaveBeenCalledTimes(2);
    expect((mocks.update.mock.calls[1][1] as Record<string, unknown>)['publicTournaments/root/seekingPartners']).toBeNull();
  });

  it('does nothing for non-organizers', () => {
    useRegistrationRequestStore.setState({ requests: { 'solo-1': solo as never }, loadedTournamentIds: { root: true, 'cat-a': true } });
    renderHook(() => useSeekingPartnersPublisher('cat-a', false));
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('survives a rejected write (rules not deployed) and retries on the next change', async () => {
    mocks.update.mockRejectedValueOnce(Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' }));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    useRegistrationRequestStore.setState({ requests: { 'solo-1': solo as never }, loadedTournamentIds: { root: true, 'cat-a': true } });
    renderHook(() => useSeekingPartnersPublisher('cat-a', true));
    await act(async () => { await Promise.resolve(); });
    expect(warn).toHaveBeenCalled();
    act(() => { useRegistrationRequestStore.setState({ requests: { 'solo-1': { ...solo } as never } }); });
    expect(mocks.update.mock.calls.length).toBeGreaterThanOrEqual(2);
    warn.mockRestore();
  });
});
