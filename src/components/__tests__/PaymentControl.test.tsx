import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PairPaymentControl, PaymentControl, RequestPaymentControl } from '../PairPayment';
import { authWrapper } from '../../test/authHarness';
import { usePairStore } from '../../stores/pairStore';
import { useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useToastStore } from '../../stores/toastStore';
import type { Pair } from '../../types';
import type { PartnerInterestRequest, SoloRegistrationRequest, TeamRegistrationRequest } from '../../types/registrationRequest';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  set: vi.fn(),
  update: vi.fn(),
  onValue: vi.fn(() => () => {}),
}));
vi.mock('../../lib/firebase', () => ({ getFirebaseDatabase: vi.fn(() => mocks.db) }));
vi.mock('firebase/database', () => ({ ref: mocks.ref, set: mocks.set, update: mocks.update, onValue: mocks.onValue }));

const now = '2026-05-01T10:00:00.000Z';

function pair(overrides: Partial<Pair> = {}): Pair {
  return {
    id: 'p1', teamName: 'Alpha', tournamentId: 'cat-1', isActive: true, createdAt: now,
    player1: { id: 'a', name: 'Anna' }, player2: { id: 'b', name: 'Bo' }, ...overrides,
  };
}
const team: TeamRegistrationRequest = {
  id: 'team-1', tournamentId: 'cat-1', type: 'team_registration', status: 'pending', teamName: 'Req Team',
  player1: { name: 'Cy' }, player2: { name: 'Di' }, requester: { name: 'Cy', email: 'cy@example.com' },
  paymentStatus: 'unpaid', createdAt: now, updatedAt: now,
};
const solo: SoloRegistrationRequest = {
  id: 'solo-1', tournamentId: 'cat-1', type: 'solo_registration', status: 'approved', teamName: 'Eve',
  player1: { name: 'Eve', email: 'eve@example.com' }, requester: { name: 'Eve', email: 'eve@example.com' },
  paymentStatus: 'paid', publicConsent: false, createdAt: now, updatedAt: now,
};
const interest: PartnerInterestRequest = {
  id: 'int-1', tournamentId: 'cat-1', type: 'partner_interest', status: 'pending', teamName: 'Finn',
  targetSoloId: 'solo-1', requester: { name: 'Finn', email: 'finn@example.com' }, paymentStatus: 'unpaid',
  createdAt: now, updatedAt: now,
};

function toasts() {
  return useToastStore.getState().toasts.map((toast) => toast.message);
}

describe('payment control', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.update.mockResolvedValue(undefined);
    useToastStore.setState({ toasts: [] });
    usePairStore.setState({ pairs: { p1: pair() } });
    useRegistrationRequestStore.setState({ requests: { [team.id]: team, [solo.id]: solo, [interest.id]: interest } });
  });
  afterEach(() => cleanup());

  it('marks a team paid in one tap, confirms the toast, and undoes via the same control', () => {
    const { rerender } = render(<PairPaymentControl pair={pair()} />);
    expect(screen.getByTestId('payment-control').getAttribute('data-payment-state')).toBe('unpaid');
    fireEvent.click(screen.getByRole('radio', { name: 'Mark Alpha as paid' }));
    expect(usePairStore.getState().pairs.p1).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
    expect(toasts()).toContain('Marked Alpha as paid');

    rerender(<PairPaymentControl pair={usePairStore.getState().pairs.p1} />);
    expect(screen.getByTestId('payment-control').getAttribute('data-payment-state')).toBe('paid');
    fireEvent.click(screen.getByRole('radio', { name: 'Mark Alpha as unpaid' }));
    expect(usePairStore.getState().pairs.p1).toMatchObject({ paymentStatus: 'unpaid', paymentConfirmed: false });
    expect(toasts()).toContain('Marked Alpha as unpaid');
  });

  it('asks the organizer to confirm a team the registrant reported as paid', () => {
    const reported = pair({ paymentStatus: 'paid' });
    usePairStore.setState({ pairs: { p1: reported } });
    render(<PairPaymentControl pair={reported} />);
    expect(screen.getByTestId('payment-control').getAttribute('data-payment-state')).toBe('reported_paid');
    expect(screen.getByRole('radio', { name: /Reported paid by registrant/ }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Confirm payment for Alpha' }));
    expect(usePairStore.getState().pairs.p1.paymentConfirmed).toBe(true);
  });

  it.each(['editor', 'scorekeeper', 'viewer', null] as const)('renders no payment UI at all for %s', (role) => {
    const { container } = render(<PairPaymentControl pair={pair({ paymentStatus: 'paid', paymentConfirmed: true })} />, { wrapper: authWrapper(role) });
    expect(container.textContent).toBe('');
    expect(screen.queryByTestId('payment-control')).toBeNull();
    const request = render(<RequestPaymentControl request={team} name="Req Team" />, { wrapper: authWrapper(role) });
    expect(request.container.textContent).toBe('');
  });

  it.each(['owner', 'admin'] as const)('lets %s mark payment', (role) => {
    render(<PairPaymentControl pair={pair()} />, { wrapper: authWrapper(role) });
    fireEvent.click(screen.getByRole('radio', { name: 'Mark Alpha as paid' }));
    expect(usePairStore.getState().pairs.p1).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
  });

  it('is one uniform radiogroup in every state: same segments, same size classes, no extra row', () => {
    const signatures = (['unpaid', 'reported_paid', 'paid'] as const).map((state) => {
      const { container, unmount } = render(<PaymentControl state={state} name="Alpha" onChange={() => {}} />);
      const group = screen.getByRole('radiogroup', { name: 'Payment for Alpha' });
      const radios = within(group).getAllByRole('radio');
      expect(radios).toHaveLength(3);
      expect(radios.filter((radio) => radio.getAttribute('aria-checked') === 'true')).toHaveLength(1);
      expect(radios.map((radio) => radio.textContent)).toEqual(['Unpaid', 'Reported', 'Paid']);
      expect(container.querySelectorAll('button')).toHaveLength(2);
      const sig = radios.map((radio) => ['h-11', 'sm:h-9', 'sm:w-24', 'flex-1'].every((c) => radio.className.split(' ').includes(c))).join();
      unmount();
      return sig;
    });
    expect(new Set(signatures)).toEqual(new Set(['true,true,true']));
  });

  it('cannot be changed while saving or disabled', () => {
    const onChange = vi.fn();
    const { rerender } = render(<PaymentControl state="unpaid" name="Alpha" pending onChange={onChange} />);
    expect(screen.getByRole('radiogroup').getAttribute('aria-busy')).toBe('true');
    expect((screen.getByRole('radio', { name: 'Mark Alpha as paid' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Mark Alpha as paid' }));
    rerender(<PaymentControl state="unpaid" name="Alpha" disabled onChange={onChange} />);
    fireEvent.click(screen.getByRole('radio', { name: 'Mark Alpha as paid' }));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('supports arrow keys inside the group', () => {
    const onChange = vi.fn();
    render(<PaymentControl state="unpaid" name="Alpha" onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole('radiogroup'), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('paid');
  });

  it.each([
    ['pending team request', team, 'Req Team'],
    ['waiting solo player', solo, 'Eve'],
    ['team-up request', interest, 'Finn'],
  ])('marks a %s paid with confirmation and updates the request path optimistically', async (_label, request, name) => {
    render(<RequestPaymentControl request={useRegistrationRequestStore.getState().requests[request.id]} name={name} />);
    const control = within(screen.getByTestId('payment-control'));
    // A self-reported solo shows "Confirm payment" on the Paid segment; the others "Mark as paid".
    fireEvent.click(control.getByRole('radio', { name: new RegExp(`^(Mark ${name} as paid|Confirm payment for ${name})$`) }));
    expect(useRegistrationRequestStore.getState().requests[request.id]).toMatchObject({ paymentStatus: 'paid', paymentConfirmed: true });
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith(
      { path: `registrationRequests/cat-1/${request.id}` },
      expect.objectContaining({ paymentStatus: 'paid', paymentConfirmed: true, status: request.status }),
    ));
    expect(toasts()).toContain(`Marked ${name} as paid`);
  });

  it('treats a self-reported solo as reported until confirmed, and un-marking writes explicit false', async () => {
    const { rerender } = render(<RequestPaymentControl request={solo} name="Eve" />);
    expect(screen.getByTestId('payment-control').getAttribute('data-payment-state')).toBe('reported_paid');
    fireEvent.click(screen.getByRole('radio', { name: 'Confirm payment for Eve' }));
    rerender(<RequestPaymentControl request={useRegistrationRequestStore.getState().requests['solo-1']} name="Eve" />);
    expect(screen.getByTestId('payment-control').getAttribute('data-payment-state')).toBe('paid');
    await waitFor(() => expect(screen.getByRole('radiogroup').getAttribute('aria-busy')).toBeNull());
    fireEvent.click(screen.getByRole('radio', { name: 'Mark Eve as unpaid' }));
    await waitFor(() => expect(mocks.update).toHaveBeenLastCalledWith(
      { path: 'registrationRequests/cat-1/solo-1' },
      expect.objectContaining({ paymentStatus: 'unpaid', paymentConfirmed: false }),
    ));
  });

  it('rolls the change back and tells the organizer when the write is rejected', async () => {
    mocks.update.mockRejectedValue(new Error('PERMISSION_DENIED'));
    render(<RequestPaymentControl request={team} name="Req Team" />);
    fireEvent.click(screen.getByRole('radio', { name: 'Mark Req Team as paid' }));
    await waitFor(() => expect(toasts().some((message) => message.includes('Could not save payment for Req Team'))).toBe(true));
    expect(useRegistrationRequestStore.getState().requests['team-1']).toMatchObject({ paymentStatus: 'unpaid' });
    expect(useRegistrationRequestStore.getState().requests['team-1']).not.toHaveProperty('paymentConfirmed');
  });
});
