import type { Pair, PaymentStatus } from '../types/pair';
import type { RegistrationRequest } from '../types/registrationRequest';

/**
 * Marker written into the request `note` ONLY when the database rules do not yet
 * accept the `paymentStatus` field (old rules deployed). Lets the app work with
 * both old and new rules; organizer clients read it back via requestPaymentStatus.
 */
export const PAYMENT_NOTE_PREFIX = 'Payment reported: ';

export function paymentNote(status: PaymentStatus): string {
  return `${PAYMENT_NOTE_PREFIX}${status}`;
}

export function requestPaymentStatus(request: RegistrationRequest): PaymentStatus | undefined {
  if (request.type === 'check_in') return undefined;
  if (request.paymentStatus === 'paid' || request.paymentStatus === 'unpaid') return request.paymentStatus;
  const note = request.note?.trim();
  if (note === paymentNote('paid')) return 'paid';
  if (note === paymentNote('unpaid')) return 'unpaid';
  return undefined;
}

/** Note text to show organizers: hides the machine-written payment marker. */
export function visibleRequestNote(request: RegistrationRequest): string | undefined {
  const note = request.note?.trim();
  if (!note || note === paymentNote('paid') || note === paymentNote('unpaid')) return undefined;
  return note;
}

export type PaymentState = 'paid' | 'reported_paid' | 'unpaid';

export function pairPaymentState(pair: Pick<Pair, 'paymentStatus' | 'paymentConfirmed'>): PaymentState {
  if (pair.paymentStatus !== 'paid') return 'unpaid';
  return pair.paymentConfirmed ? 'paid' : 'reported_paid';
}

export function requestPaymentState(status: PaymentStatus | undefined): PaymentState {
  return status === 'paid' ? 'reported_paid' : 'unpaid';
}

/** Payment state of a request: confirmed by an organizer, only reported by the registrant, or unpaid. */
export function requestPaymentStateOf(request: RegistrationRequest): PaymentState {
  const status = requestPaymentStatus(request);
  if (status === 'paid' && 'paymentConfirmed' in request && request.paymentConfirmed === true) return 'paid';
  return requestPaymentState(status);
}

/** True when an organizer has confirmed the payment on a request. */
export function requestPaymentConfirmed(request: RegistrationRequest): boolean {
  return requestPaymentStateOf(request) === 'paid';
}

export const PAYMENT_LABELS: Record<PaymentState, string> = {
  paid: 'Paid',
  reported_paid: 'Reported paid',
  unpaid: 'Unpaid',
};

export const PAYMENT_BADGE_VARIANT: Record<PaymentState, string> = {
  paid: 'success',
  reported_paid: 'warning',
  unpaid: 'danger',
};

/** Teams that have neither reported nor been confirmed as paid. */
export function countUnpaid(pairs: Pair[]): number {
  return pairs.filter((pair) => pairPaymentState(pair) === 'unpaid').length;
}
