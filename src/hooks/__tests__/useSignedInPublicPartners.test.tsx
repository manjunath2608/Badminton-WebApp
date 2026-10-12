import { describe, expect, it, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  listeners: new Map<string, (snap: { val: () => unknown }) => void>(),
}));

vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => ({ path }),
  onValue: (r: { path: string }, cb: (snap: { val: () => unknown }) => void) => {
    mocks.listeners.set(r.path, cb);
    return () => mocks.listeners.delete(r.path);
  },
}));
vi.mock('../../lib/firebase', () => ({ getFirebaseDatabase: () => ({}) }));

import { useSignedInPublicPartners } from '../useSignedInPublicPartners';
import { useSeekingPartnersStore } from '../../stores/seekingPartnersStore';
import { useTournamentStore } from '../../stores/tournamentStore';

describe('useSignedInPublicPartners', () => {
  beforeEach(() => {
    mocks.listeners.clear();
    useSeekingPartnersStore.getState().reset();
    useTournamentStore.setState({ tournaments: {} });
  });

  it('loads the public partner list for a signed-in session on a spectator route', () => {
    renderHook(() => useSignedInPublicPartners(true, 'root1'));
    const listener = mocks.listeners.get('publicTournaments/root1/seekingPartners');
    expect(listener).toBeTruthy();
    act(() => listener!({
      val: () => ({ a: { id: 'a', categoryId: 'c1', firstName: 'Ravikumar', note: 'Intermediate' } }),
    }));
    expect(useSeekingPartnersStore.getState().partners.a?.firstName).toBe('Ravikumar');
  });

  it('uses the parent event id when the route is a category', () => {
    useTournamentStore.setState({
      tournaments: { c1: { id: 'c1', parentTournamentId: 'root1' } as never },
    });
    renderHook(() => useSignedInPublicPartners(true, 'c1'));
    expect(mocks.listeners.has('publicTournaments/root1/seekingPartners')).toBe(true);
  });

  it('does nothing when disabled', () => {
    renderHook(() => useSignedInPublicPartners(false, 'root1'));
    expect(mocks.listeners.size).toBe(0);
  });
});
