import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { playerKey } from './club';
import { projectionPatch, sameProjection, useWeeklyLedger } from './useWeeklyMoney';

let receive: (snap: { val: () => unknown }) => void;
const updateMock = vi.fn();

vi.mock('../lib/firebase', () => ({
  getFirebaseDatabase: () => ({}),
  getFirebaseAuth: () => null,
}));
vi.mock('firebase/database', () => ({
  ref: vi.fn((_db: unknown, path?: string) => ({ path })),
  onValue: (_ref: unknown, next: typeof receive) => {
    receive = next;
    return () => {};
  },
  runTransaction: vi.fn(),
  update: (...args: unknown[]) => updateMock(...args),
}));

const ledger = {
  credits: { c1: { name: 'RK', amount: 20000, at: 1, note: 'topup' } },
  history: {
    h1: {
      sessionId: 's', name: 'Dia', action: 'unpaid' as const, method: 'external' as const,
      amount: 0, at: 2, removal: 'unpaid' as const, cancelReason: 'player' as const,
      sessionStart: 1000, cancelledAt: 999,
    },
  },
};
// Exactly as Firebase returns it: children in alphabetical key order.
const publishedBook = {
  ledger,
  balances: { [playerKey('RK')]: { amount: 20000, name: 'RK' } },
  cancellations: { [playerKey('Dia')]: { late: 1, name: 'Dia', player: 1 } },
};

beforeEach(() => {
  updateMock.mockReset().mockResolvedValue(undefined);
});

describe('public projection publishing', () => {
  it('treats Firebase key order as the same projection (regression: always-stale rewrite)', () => {
    expect(sameProjection({ a: { name: 'RK', amount: 20000 } }, { a: { amount: 20000, name: 'RK' } })).toBe(true);
    expect(sameProjection({ a: { name: 'Dia', player: 1, late: 1 } }, { a: { late: 1, name: 'Dia', player: 1 } })).toBe(true);
    expect(sameProjection({ a: { name: 'RK', amount: 1 } }, { a: { amount: 20000, name: 'RK' } })).toBe(false);
    expect(projectionPatch(publishedBook)).toBeNull();
  });

  it('patch contains only rule-valid projection fields, empty projections delete the node', () => {
    const patch = projectionPatch({ ledger, balances: {}, cancellations: {} });
    expect(patch).toEqual({
      balances: { [playerKey('RK')]: { name: 'RK', amount: 20000 } },
      cancellations: { [playerKey('Dia')]: { name: 'Dia', player: 1, late: 1 } },
    });
    for (const entry of Object.values(patch!.balances!)) {
      expect(Object.keys(entry).sort()).toEqual(['amount', 'name']);
      expect(Number.isInteger(entry.amount) && entry.amount > 0).toBe(true);
      expect(entry.name.length).toBeLessThanOrEqual(80);
    }
    for (const entry of Object.values(patch!.cancellations!))
      expect(Object.keys(entry).sort()).toEqual(['late', 'name', 'player']);
    expect(projectionPatch({
      ledger: { credits: {} },
      balances: publishedBook.balances,
      cancellations: publishedBook.cancellations,
    })).toEqual({ balances: null, cancellations: null });
  });

  it('does not write when projections already match, whatever the key order', async () => {
    const { result } = renderHook(() => useWeeklyLedger(true));
    act(() => receive({ val: () => publishedBook }));
    await waitFor(() => expect(result.current.ledger).toEqual(ledger));
    expect(updateMock).not.toHaveBeenCalled();
    expect(result.current.error).toBe('');
  });

  it('publishes only projection nodes when stale, and Retry republishes with the reason shown', async () => {
    updateMock.mockRejectedValueOnce(new Error('PERMISSION_DENIED: Permission denied'));
    const { result } = renderHook(() => useWeeklyLedger(true));
    act(() => receive({ val: () => ({ ledger, balances: {}, cancellations: {} }) }));
    await waitFor(() => expect(result.current.error).toContain('PERMISSION_DENIED'));
    expect(result.current.error).toContain('Could not refresh public balances');
    // Only the projection nodes are written, never the whole book.
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(Object.keys(updateMock.mock.calls[0][1]).sort()).toEqual(['balances', 'cancellations']);

    await act(async () => { await result.current.retry(); });
    expect(updateMock).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBe('');
  });
});
