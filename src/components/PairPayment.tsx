import { Badge } from './common/Badge';
import { usePairStore } from '../stores/pairStore';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useToastStore } from '../stores/toastStore';
import type { Pair, PaymentStatus } from '../types';
import type { RegistrationRequest } from '../types/registrationRequest';
import {
  PAYMENT_BADGE_VARIANT,
  PAYMENT_LABELS,
  pairPaymentState,
  requestPaymentStateOf,
  type PaymentState,
} from '../utils/payment';

/**
 * Organizer-only payment UI. Never render any of this on public pages: payment state is private
 * and is not part of the public snapshot.
 */

/** Read-only state badge (Paid / Reported paid / Unpaid). */
export function PaymentBadge({ state }: { state: PaymentState }) {
  return <Badge variant={PAYMENT_BADGE_VARIANT[state]}>{PAYMENT_LABELS[state]}</Badge>;
}

/** Organizer-only payment badge for a team. */
export function PairPaymentBadge({ pair }: { pair: Pair }) {
  return <PaymentBadge state={pairPaymentState(pair)} />;
}

const SEGMENT = 'inline-flex min-h-11 min-w-20 flex-1 items-center justify-center px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 motion-reduce:transition-none sm:flex-none';

interface PaymentControlProps {
  state: PaymentState;
  /** Who is being marked (team name or person name): used in labels and the toast. */
  name: string;
  /** Editor, admin and owner only. Everyone else gets the read-only badge. */
  canEdit: boolean;
  onChange: (status: PaymentStatus) => void;
}

/**
 * "Payment: Unpaid | Paid" segmented control. One tap marks paid, one tap on Unpaid undoes it.
 * When the registrant said they paid, the amber "Reported paid" state asks the organizer to
 * confirm. Always visible in the row (no menu), full width on phones.
 */
export function PaymentControl({ state, name, canEdit, onChange }: PaymentControlProps) {
  const addToast = useToastStore((s) => s.addToast);
  if (!canEdit) return <PaymentBadge state={state} />;

  const set = (status: PaymentStatus) => {
    const next: PaymentState = status === 'paid' ? 'paid' : 'unpaid';
    if (state === next) return;
    onChange(status);
    addToast({ type: 'success', message: `Marked ${name} as ${status}` });
  };

  const reported = state === 'reported_paid';
  return (
    <div className="w-full sm:w-auto" data-testid="payment-control" data-payment-state={state}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-xs font-bold uppercase tracking-[0.1em] text-slate-500">Payment</span>
        <div
          role="group"
          aria-label={`Payment for ${name}`}
          className={`flex min-w-0 flex-1 overflow-hidden rounded-lg border-2 sm:flex-none ${
            state === 'paid' ? 'border-emerald-600' : reported ? 'border-amber-500' : 'border-red-300'
          }`}
        >
          <button
            type="button"
            aria-pressed={state === 'unpaid'}
            aria-label={`Mark ${name} as unpaid`}
            onClick={() => set('unpaid')}
            className={`${SEGMENT} ${state === 'unpaid' ? 'bg-red-600 text-white' : 'bg-white text-slate-600 hover:bg-red-50'}`}
          >
            Unpaid
          </button>
          <button
            type="button"
            aria-pressed={state === 'paid'}
            aria-label={`Mark ${name} as paid`}
            onClick={() => set('paid')}
            className={`${SEGMENT} border-l border-slate-200 ${
              state === 'paid' ? 'bg-emerald-600 text-white' : reported ? 'bg-amber-50 text-amber-900 hover:bg-amber-100' : 'bg-white text-slate-600 hover:bg-emerald-50'
            }`}
          >
            Paid
          </button>
        </div>
      </div>
      {reported && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-inset ring-amber-200">
          <span className="min-w-0 flex-1 font-semibold">Reported paid by registrant — confirm?</span>
          <button
            type="button"
            aria-label={`Confirm payment for ${name}`}
            onClick={() => set('paid')}
            className="inline-flex min-h-11 items-center rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            Confirm paid
          </button>
        </div>
      )}
    </div>
  );
}

/** Payment control for a team (a pair). */
export function PairPaymentControl({ pair, canEdit }: { pair: Pair; canEdit: boolean }) {
  const setPairPayment = usePairStore((s) => s.setPairPayment);
  return (
    <PaymentControl
      state={pairPaymentState(pair)}
      name={pair.teamName}
      canEdit={canEdit}
      onChange={(status) => setPairPayment(pair.id, status)}
    />
  );
}

/** Payment control for a pending team request, a waiting solo player or a team-up request. */
export function RequestPaymentControl({ request, name, canEdit }: { request: RegistrationRequest; name: string; canEdit: boolean }) {
  const setRequestPayment = useRegistrationRequestStore((s) => s.setRequestPayment);
  const addToast = useToastStore((s) => s.addToast);
  if (request.type === 'check_in') return null;
  return (
    <PaymentControl
      state={requestPaymentStateOf(request)}
      name={name}
      canEdit={canEdit}
      onChange={(status) => {
        void setRequestPayment(request.tournamentId, request.id, status).then((result) => {
          if (!result.ok) addToast({ type: 'error', message: `Could not save payment for ${name}. It was reverted.` });
        });
      }}
    />
  );
}
